import { routeError } from "@/lib/scopepay-server";
import { onboardingLink } from "@/lib/scopepay-setup";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { url } = await onboardingLink(request);
    return new Response(null, {
      status: 303,
      headers: { Location: url, "Cache-Control": "no-store" },
    });
  } catch (error) {
    return routeError(error);
  }
}
