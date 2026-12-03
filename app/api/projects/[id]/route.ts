import { AppError, applyAction, cleanText, event } from "@/lib/scopepay-core";
import {
  analyzeRequest,
  checkOrigin,
  jsonBody,
  loadProject,
  projectResponse,
  reconcileSession,
  routeError,
  saveProject,
  stripeRequest,
} from "@/lib/scopepay-server";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    let loaded = await loadProject(request, id);
    const sessionId = new URL(request.url).searchParams.get(
      "checkout_session_id",
    );
    if (sessionId) {
      if (!/^cs_test_[A-Za-z0-9_]+$/.test(sessionId))
        throw new AppError(400, "This is not a valid test Checkout session.");
      const session = await stripeRequest(
        `/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
      );
      if (session.metadata?.scopepay_project !== id)
        throw new AppError(
          400,
          "This Checkout session belongs to another project.",
        );
      await reconcileSession(session);
      loaded = await loadProject(request, id);
    }
    return projectResponse(loaded.project, loaded.role);
  } catch (error) {
    return routeError(error);
  }
}

export async function PATCH(request: Request, context: Context) {
  try {
    checkOrigin(request);
    const { id } = await context.params;
    const { project, row, role } = await loadProject(request, id);
    const payload = await jsonBody(request);
    if (payload.action === "analyze") {
      if (role !== "seller")
        throw new AppError(403, "Only the service provider can analyze a request.");
      if (!project.basePayment)
        throw new AppError(
          409,
          "Complete the original package payment before reviewing extra work.",
        );
      if (
        project.timeline.filter((item) => item.type === "request").length >= 10
      )
        throw new AppError(
          429,
          "This demo project has reached its 10 request reviews. Start another project to try a different package.",
        );
      const text = cleanText(payload.request, "", 3000);
      if (text.length < 8)
        throw new AppError(
          400,
          "Add a little more detail about the client request.",
        );
      project.analysis = await analyzeRequest(project, text);
      project.timeline.push(
        event("request", "Client request reviewed", project.analysis.headline),
      );
    } else {
      applyAction(project, payload, role, project.paymentMode !== "stripe");
    }
    await saveProject(project, row.version);
    return projectResponse(project, role);
  } catch (error) {
    return routeError(error);
  }
}
