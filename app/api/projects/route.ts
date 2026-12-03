import { AppError, hashToken, makeProject } from "@/lib/scopepay-core";
import {
  checkOrigin,
  config,
  db,
  jsonBody,
  randomToken,
  response,
  routeError,
  visitor,
} from "@/lib/scopepay-server";
import type { Project } from "@/lib/scopepay-types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const session = await visitor(request, true);
    const rows = await db()
      .prepare(
        "SELECT payload FROM scopepay_projects WHERE owner_hash = ? ORDER BY updated_at DESC LIMIT 25",
      )
      .bind(session.hash)
      .all<{ payload: string }>();
    const projects = rows.results.map(
      (row) => JSON.parse(row.payload) as Project,
    );
    return response(
      { projects, config: await config() },
      200,
      session.cookie ? { "Set-Cookie": session.cookie } : undefined,
    );
  } catch (error) {
    return routeError(error);
  }
}

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const session = await visitor(request, true);
    const payload = await jsonBody(request);
    const appConfig = await config();
    if (payload.paymentMode === "stripe" && !appConfig.stripeReady)
      throw new AppError(
        409,
        "Connect a Stripe test account before creating a Stripe project.",
      );
    const count = await db()
      .prepare(
        "SELECT count(*) AS total FROM scopepay_projects WHERE owner_hash = ?",
      )
      .bind(session.hash)
      .first<{ total: number }>();
    if ((count?.total || 0) >= 25)
      return response(
        {
          error:
            "This demo session already has 25 projects. Reuse an existing project.",
        },
        400,
      );
    const buyerToken = randomToken();
    const project = makeProject(payload, buyerToken);
    await db()
      .prepare(
        "INSERT INTO scopepay_projects (id, owner_hash, buyer_hash, payload, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        project.id,
        session.hash,
        await hashToken(buyerToken),
        JSON.stringify(project),
        project.version,
        project.createdAt,
        project.updatedAt,
      )
      .run();
    return response(
      { project, config: appConfig, role: "seller" },
      201,
      session.cookie ? { "Set-Cookie": session.cookie } : undefined,
    );
  } catch (error) {
    return routeError(error);
  }
}
