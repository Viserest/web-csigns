
import { AutoRouter, IRequestStrict, RequestHandler } from "itty-router";
import * as d from "drizzle-orm";
import { drizzle, DrizzleD1Database } from "drizzle-orm/d1";
import { getCookie, reply, Uuid } from "webutils";
import { createHandlers } from "webutils/handler";

import * as schema from "./schema";
import { router as pagesRouter } from "./pages";
import { router as apisRouter } from "./apis";

export const X_OPTIONS = {
	// urls
	BASE_URL: "https://commercialsigns.biz/",
	BASE_WWW_URL: "https://www.commercialsigns.biz/",
	S3_BUCKET_URL: "https://s3.commercialsigns.biz/",
	FORM_SCRIPT_URL: "/js/form.browser.js",
	// config
	SESSION_COOKIE_NAME: "session_id",
	SESSION_COOKIE_EXPIRE: 6 * 60 * 60, // 6hrs
	// information
	EMAIL: "info@commercialsigns.biz",
	PHONE1: "785-825-6373",
	PHONE2: "785-825-6367",
	LOCATION: "833 East Crawford St, Salina, KS 67401",
	HOURS_OPEN: "Monday-Friday 9am-5pm",
	HOURS_CLOSED: "Saturday-Sunday",
	DESCRIPTION: "Customize your design online or with us! " +
		"Commercial Signs in Salina, Kansas. " +
		"Screen Printing on t-shirts, hoodies, polos, election signs. " +
		"Vinyl decals for vehicles, banners, aluminum signs, magnets.",
	PHOTO_LOGO: "/images/logo.png",
	PHOTO_FAVICON: "/images/favicon.png",
	PHOTO_FAVICON_APPLE: "/images/favicon-apple.png",
	PHOTO_PRINTING: "/images/printing.png",
	PHOTO_VINYL: "/images/vinyl.png",
	PHOTO_SUPPLIES: "/images/supplies.png",
};

export interface Bindings {
	DB: D1Database;
	IMAGES: R2Bucket;
}
export type Args = [env: Bindings, ctx: ExecutionContext];
export type AnyArgs = [...Args, ...rest: any[]];
export type Db = DrizzleD1Database<typeof schema>;
export type RequestBase = IRequestStrict;
export type RequestDb = RequestBase & {
	db: Db;
}
export type RequestUser = RequestDb & {
	user: schema.User;
}

export const { handler, op } = createHandlers<RequestBase, Args>({
	getDb: (req, env) => (req as any).db ?? drizzle(env.DB),
});

/** Runs when a middleware rejects. Receives the same arguments as the route. */
export type OnError<A extends AnyArgs = Args> = (
	req: RequestBase,
	...args: A
) => Response | Promise<Response>;

/**  Attaches `req.db`. Never rejects. */
export function setDb<A extends AnyArgs = Args>(): RequestHandler<RequestDb, A> {
	return (req, ...args) => {
		req.db ??= drizzle(args[0].DB);
	};
}

/**  Attach `req.db` and `req.user`. On any failure it returns `onError(req, ...args)`. */
export function setUser<A extends AnyArgs = Args>(
	onError: OnError<A> = () => reply("Unauthorized", 401),
): RequestHandler<RequestUser, A> {
	return async (req, ...args) => {
		req.db ??= drizzle(args[0].DB);

		// Get session id
		const cookie = getCookie(req.headers, X_OPTIONS.SESSION_COOKIE_NAME);
		if (!cookie.d.ok) return onError(req, ...args);

		// Convert to uuid
		const idSession = Uuid.fromString(cookie.d.value);
		if (!idSession.d.ok) return onError(req, ...args);

		// Get user
		const result = await req.db
			.select({ ...d.getTableColumns(schema.users) })
			.from(schema.users)
			.innerJoin(schema.sessions, d.eq(schema.users.id, schema.sessions.userId))
			.where(d.eq(
				schema.sessions.id,
				Buffer.from(idSession.d.value.toBytes()),
			))
			.limit(1)
			.get();
		if (!result) return onError(req, ...args);

		req.user = result;
	};
}

const router = AutoRouter<RequestBase, AnyArgs>();
router.all("/*", pagesRouter.fetch);
router.all("/api/v1/*", apisRouter.fetch);

export default {
	...router
} satisfies ExportedHandler<Env>;
