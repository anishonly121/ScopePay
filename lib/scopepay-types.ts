export type Payment = {
  id: string;
  amount: number;
  fee: number;
  sellerAmount: number;
  mode: "preview" | "stripe";
  paidAt: string;
  sessionId?: string;
};

export type ChangeOrder = {
  id: string;
  title: string;
  description: string;
  scheduleImpact?: string;
  amount: number;
  status: "proposed" | "approved" | "paid";
  createdAt: string;
  approvedAt: string | null;
  payment: Payment | null;
};

export type ScopeAnalysis = {
  request: string;
  classification: "extra_work" | "included" | "needs_review";
  headline: string;
  reasoning: string;
  included: string[];
  extra: string[];
  suggestedTitle: string;
  suggestedAmount: number;
  draftResponse: string;
  engine: "rules" | "ai";
  createdAt: string;
};

export type TimelineEvent = {
  id: string;
  type:
    | "created"
    | "scope_approved"
    | "payment"
    | "request"
    | "proposal"
    | "change_approved"
    | "delivered";
  title: string;
  description: string;
  createdAt: string;
};

export type Project = {
  id: string;
  scenario?: "design" | "renovation";
  title: string;
  clientName: string;
  freelancerName: string;
  description: string;
  deliverables: string[];
  includedRevisions: number;
  baseAmount: number;
  currency: "sgd";
  paymentMode: "preview" | "stripe";
  scopeApprovedAt: string | null;
  basePayment: Payment | null;
  changes: ChangeOrder[];
  analysis: ScopeAnalysis | null;
  deliveryUrl: string | null;
  timeline: TimelineEvent[];
  createdAt: string;
  updatedAt: string;
  version: number;
  buyerToken?: string;
};

export type AppConfig = {
  stripeReady: boolean;
  aiReady: boolean;
  paymentMode: "preview" | "stripe";
  platformFeeBps: number;
  connectedAccountId?: string;
  voteUrl?: string;
};

export type ProjectResponse = {
  project: Project;
  config: AppConfig;
  role?: "seller" | "buyer";
};
