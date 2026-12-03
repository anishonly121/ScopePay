import type {
  ChangeOrder,
  Payment,
  Project,
  ScopeAnalysis,
  TimelineEvent,
} from "./scopepay-types";

export class AppError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function cleanText(value: unknown, fallback = "", max = 2000): string {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "string")
    throw new AppError(400, "Please enter text in this field.");
  const text = value.trim();
  if (text.length > max)
    throw new AppError(400, `Please keep this field under ${max} characters.`);
  return text || fallback;
}

export function amountCents(value: unknown, fallback = 5000): number {
  const amount = value === undefined ? fallback : value;
  if (
    typeof amount !== "number" ||
    !Number.isSafeInteger(amount) ||
    amount < 100 ||
    amount > 1000000
  ) {
    throw new AppError(
      400,
      "Enter an amount between S$1 and S$10,000, in whole cents.",
    );
  }
  return amount;
}

export function event(
  type: TimelineEvent["type"],
  title: string,
  description: string,
): TimelineEvent {
  return {
    id: crypto.randomUUID(),
    type,
    title,
    description,
    createdAt: new Date().toISOString(),
  };
}

export function makeProject(
  payload: Record<string, unknown>,
  buyerToken: string,
): Project {
  const scenario = payload.scenario === undefined ? "design" : payload.scenario;
  if (scenario !== "design" && scenario !== "renovation")
    throw new AppError(400, "Choose a supported project scenario.");
  const includedRevisions = payload.includedRevisions ?? (scenario === "renovation" ? 0 : 1);
  if (
    typeof includedRevisions !== "number" ||
    !Number.isInteger(includedRevisions) ||
    includedRevisions < 0 ||
    includedRevisions > 20
  )
    throw new AppError(400, "Choose between 0 and 20 included revisions.");
  let deliverables = scenario === "renovation" ? [
    "Install measured wall and base cabinets for the agreed kitchen run",
    "Apply the agreed laminate finish to installed cabinet fronts",
    "Complete final alignment checks and installation-stage handover",
  ] : [
    "Two initial logo concepts",
    includedRevisions === 0
      ? "No revisions included"
      : `${includedRevisions === 1 ? "One" : includedRevisions} revision${includedRevisions === 1 ? "" : "s"} of the selected concept`,
    "Final logo in SVG and PNG",
  ];
  if (payload.deliverables !== undefined) {
    if (
      !Array.isArray(payload.deliverables) ||
      payload.deliverables.length < 1 ||
      payload.deliverables.length > 12
    )
      throw new AppError(400, "Add between 1 and 12 deliverables.");
    deliverables = payload.deliverables
      .map((value) => cleanText(value, "", 300))
      .filter(Boolean);
    if (!deliverables.length)
      throw new AppError(400, "Add at least one deliverable.");
  }
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    scenario,
    title: cleanText(payload.title, scenario === "renovation" ? "Kitchen carpentry – installation stage" : "Brand identity for Sunday Studio", 120),
    clientName: cleanText(payload.clientName, "Jamie Tan", 100),
    freelancerName: cleanText(payload.freelancerName, scenario === "renovation" ? "Northline Interiors" : "Alex Chen", 100),
    description: cleanText(
      payload.description,
      scenario === "renovation" ? "Fictional sample for one kitchen carpentry installation stage with an agreed layout and finish. This is not the full renovation contract." : "A considered visual identity for an independent coffee studio.",
      1500,
    ),
    deliverables,
    includedRevisions,
    baseAmount: amountCents(payload.baseAmount, scenario === "renovation" ? 100000 : 20000),
    currency: "sgd",
    paymentMode: payload.paymentMode === "stripe" ? "stripe" : "preview",
    scopeApprovedAt: null,
    basePayment: null,
    changes: [],
    analysis: null,
    deliveryUrl: null,
    timeline: [
      event(
        "created",
        "Project created",
        "The agreement is ready for the client to review.",
      ),
    ],
    createdAt: now,
    updatedAt: now,
    version: 1,
    buyerToken,
  };
}

export function makePayment(
  amount: number,
  mode: Payment["mode"],
  sessionId?: string,
): Payment {
  const fee = Math.round(amount * 0.05);
  return {
    id: crypto.randomUUID(),
    amount,
    fee,
    sellerAmount: amount - fee,
    mode,
    paidAt: new Date().toISOString(),
    ...(sessionId ? { sessionId } : {}),
  };
}

export function currentChange(project: Project): ChangeOrder | undefined {
  return project.changes.find((change) => change.status !== "paid");
}

export function payable(
  project: Project,
  target: "base" | "change",
  changeId?: unknown,
): { amount: number; targetId: string; title: string } {
  if (target === "base") {
    if (project.basePayment)
      throw new AppError(409, "This package has already been paid.");
    if (!project.scopeApprovedAt)
      throw new AppError(
        409,
        "The client must approve the package before payment.",
      );
    return {
      amount: project.baseAmount,
      targetId: "base",
      title: project.title,
    };
  }
  if (!project.basePayment)
    throw new AppError(409, "Pay for the original package before adding work.");
  const change = currentChange(project);
  if (!change) throw new AppError(409, "There is no unpaid change order.");
  if (typeof changeId !== "string" || change.id !== changeId)
    throw new AppError(
      409,
      "This quote has changed. Refresh and review the current change order before continuing.",
    );
  if (change.status !== "approved")
    throw new AppError(
      409,
      "The client must approve this change before payment.",
    );
  return { amount: change.amount, targetId: change.id, title: change.title };
}

export function applyPayment(
  project: Project,
  targetId: string,
  amount: number,
  mode: Payment["mode"],
  sessionId?: string,
): boolean {
  if (targetId === "base") {
    if (project.basePayment) {
      if (project.basePayment.sessionId === sessionId || mode === "preview")
        return false;
      throw new AppError(
        409,
        "Another payment is already recorded for this package.",
      );
    }
    if (!project.scopeApprovedAt || amount !== project.baseAmount)
      throw new AppError(400, "Payment does not match the approved package.");
    project.basePayment = makePayment(amount, mode, sessionId);
    project.timeline.push(
      event(
        "payment",
        mode === "preview"
          ? "Package payment previewed"
          : "Package payment confirmed",
        `S$${(amount / 100).toFixed(2)} · ${mode === "preview" ? "Simulated payment; no money moved." : "Verified Stripe test payment."}`,
      ),
    );
    return true;
  }
  const change = project.changes.find((item) => item.id === targetId);
  if (
    !change ||
    !project.basePayment ||
    !change.approvedAt ||
    amount !== change.amount
  )
    throw new AppError(400, "Payment does not match an approved change order.");
  if (change.payment) {
    if (change.payment.sessionId === sessionId || mode === "preview")
      return false;
    throw new AppError(
      409,
      "Another payment is already recorded for this change.",
    );
  }
  if (change.status !== "approved")
    throw new AppError(409, "This change has not been approved.");
  change.payment = makePayment(amount, mode, sessionId);
  change.status = "paid";
  project.timeline.push(
    event(
      "payment",
      mode === "preview"
        ? "Extra-work payment previewed"
        : "Extra-work payment confirmed",
      `S$${(amount / 100).toFixed(2)} · ${mode === "preview" ? "Simulated payment; no money moved." : "Verified Stripe test payment."}`,
    ),
  );
  return true;
}

export function analyzeWithRules(
  project: Project,
  request: string,
): ScopeAnalysis {
  if (project.scenario === "renovation") return analyzeRenovation(project, request);
  const lower = request.toLowerCase();
  const paidChanges = project.changes.filter(
    (change) => change.status === "paid" && change.payment,
  );
  const includedScope = [
    ...project.deliverables,
    ...paidChanges.map(
      (change) => `Paid change: ${change.title} — ${change.description}`,
    ),
  ];
  const scopeText = includedScope.join(" ").toLowerCase();
  // Rules intentionally defer ambiguous quantities and mixed requests. They do
  // not track revision usage or establish that an additional charge is owed.
  const assets = [
    /\b(?:social(?:[- ]media)?|instagram|insta)\b/i,
    /\bbusiness cards?\b/i,
    /\b(?:animation|animate|animated)\b/i,
    /\b(?:website|web page|landing page)\b/i,
    /\bflyers?\b/i,
    /\bposters?\b/i,
  ];
  const requestedAssets = assets.filter((pattern) => pattern.test(lower));
  const newAssets = requestedAssets.filter(
    (pattern) => !pattern.test(scopeText),
  );
  const additional =
    /\b(?:extra|additional|another|more|new|different)\b/i.test(lower);
  const negated = /\b(?:no|not|without|don't|do not|isn't|aren't)\b/i.test(
    lower,
  );
  const numberWords: Record<string, number> = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
  };
  const revisionMatch = lower.match(
    /(\d+|one|two|three|four|five|six)\s+(?:more\s+)?revisions?/,
  );
  const requestedRevisions = revisionMatch
    ? numberWords[revisionMatch[1]] || Number(revisionMatch[1])
    : 0;
  const hasPaidRevisionChange = paidChanges.some((change) =>
    /\brevisions?\b/i.test(`${change.title} ${change.description}`),
  );
  const exceedsBaseRevisions = requestedRevisions > project.includedRevisions;
  const requestedFormats = ["svg", "png", "pdf", "jpg", "jpeg", "figma"].filter(
    (format) => new RegExp(`\\b${format}\\b`, "i").test(lower),
  );
  const unknownFormats = requestedFormats.filter(
    (format) => !new RegExp(`\\b${format}\\b`, "i").test(scopeText),
  );
  const scopeWords = new Set(scopeText.match(/[a-z0-9]+/g) || []);
  const deliveryWords = new Set(
    "can could would you please send provide share export deliver the final files file format formats in as an a and or also me us our my your with for thanks thank i we need like get to have want may first included".split(
      " ",
    ),
  );
  const simpleRequest = (lower.match(/[a-z0-9]+/g) || []).every(
    (word) => scopeWords.has(word) || deliveryWords.has(word),
  );
  const extra =
    !negated &&
    (newAssets.length > 0 || (exceedsBaseRevisions && !hasPaidRevisionChange));
  const included =
    !negated &&
    !additional &&
    unknownFormats.length === 0 &&
    simpleRequest &&
    (requestedFormats.length > 0 ||
      requestedAssets.length > 0 ||
      (project.includedRevisions > 0 &&
        /\b(?:one|first|included)\s+revision\b/i.test(lower)));
  const classification: ScopeAnalysis["classification"] = extra
    ? "extra_work"
    : included
      ? "included"
      : "needs_review";
  const headline = extra
    ? "This request appears to add work"
    : included
      ? "This appears to fit the agreed package"
      : "A little more context is needed";
  const reasoning = extra
    ? `This request appears to add a deliverable outside the recorded scope or exceed the original ${project.includedRevisions}-revision allowance. Review the package and paid changes below, and confirm revision usage before quoting.`
    : included
      ? "The request mentions a format or revision included in the package. Confirm that the revision allowance has not already been used."
      : unknownFormats.length > 0
        ? `The requested ${unknownFormats.map((format) => format.toUpperCase()).join(", ")} format is not explicitly listed in the recorded scope. Confirm whether it is included before quoting.`
        : hasPaidRevisionChange && exceedsBaseRevisions
          ? "The project already includes a paid revision change. Remaining revision usage is not tracked, so review that purchase before proposing another charge."
          : "The request does not clearly match or exceed the recorded package and paid changes. Ask the client to clarify before quoting extra work.";
  return {
    request,
    classification,
    headline,
    reasoning,
    included: includedScope,
    extra: extra ? [request] : [],
    suggestedTitle: /social|instagram/i.test(lower)
      ? "Additional revisions and social assets"
      : "Additional design revisions",
    suggestedAmount: 5000,
    draftResponse: extra
      ? "Thanks for the new ideas! This appears to add work beyond our recorded package and paid changes. I’ll confirm what is already covered before preparing a separate quote for you to review."
      : included
        ? "Thanks for checking. This appears to be part of our agreed package. I’ll confirm the remaining revision allowance and take it from there."
        : "Thanks for the request. Could you clarify the changes and formats you need? I’ll compare them with our package before confirming any additional cost.",
    engine: "rules",
    createdAt: new Date().toISOString(),
  };
}

function analyzeRenovation(project: Project, request: string): ScopeAnalysis {
  const lower = request.toLowerCase();
  const lighting = /\b(?:led|under[- ]cabinet\s+(?:lights?|lighting)|strip\s+lights?)\b/i;
  // Negation can qualify another part of a lighting deliverable: "without
  // exposed wiring" and "at no additional cost" do not exclude the lights.
  // Only direct lighting exclusions establish absence; other negative clauses
  // remain uncertain and must never justify charging for the same asset again.
  const lightingSubject = "(?:under[- ]cabinet\\s+(?:led\\s+)?(?:lights?|lighting)|led(?:\\s+(?:strips?|lights?|lighting))?|strip\\s+lights?)";
  const excludeBeforeLighting = new RegExp(`\\b(?:exclud(?:e|es|ed|ing)|without|no|not\\s+(?:including|included))\\s+(?:(?:the|any|all)\\s+)?${lightingSubject}\\b`, "i");
  const excludeAfterLighting = new RegExp(`\\b${lightingSubject}\\s+(?:(?:is|are|was|were)\\s+)?(?:excluded|not\\s+(?:included|part\\s+of|covered))\\b`, "i");
  const claimStatus = (text: string): "included" | "excluded" | "unclear" => {
    if (/\b(?:except|unless|exceptions?|apart\s+from|other\s+than)\b/i.test(text)) return "unclear";
    const exclusion = excludeBeforeLighting.exec(text) || excludeAfterLighting.exec(text);
    if (exclusion) {
      const prefix = text.slice(0, exclusion.index);
      // An earlier lighting mention may be the supplied asset, while the later
      // exclusion applies only to its dimmer or another accessory. A negated
      // exclusion also fails to establish that lighting is absent.
      if (lighting.test(prefix) || /\b(?:not|never|don['’]t|do\s+not)\b/i.test(prefix)) return "unclear";
      return "excluded";
    }
    if (/\b(?:exclud(?:e|es|ed|ing)|without|no|not|don['’]t)\b/i.test(text)) return "unclear";
    return "included";
  };
  const paidChanges = project.changes.filter(change => change.status === "paid" && change.payment);
  const originalClaims = project.deliverables.flatMap(item => item.split(/[.;\n]|,\s*|\bbut\b/i)).filter(item => lighting.test(item));
  const originalIncludesLighting = originalClaims.some(item => claimStatus(item) === "included");
  const originalExcludesLighting = originalClaims.some(item => claimStatus(item) === "excluded");
  const originalUnclearLighting = originalClaims.some(item => claimStatus(item) === "unclear");
  const paidClaims = paidChanges.flatMap(change => [change.title, change.description]);
  const paidMentionsLighting = paidClaims.some(item => lighting.test(item));
  const paidIncludesLighting = paidChanges.some(change => lighting.test(change.title) && claimStatus(change.title) === "included");
  const requestIncludesLighting = lighting.test(lower);
  // This statement explains the old quote; it does not negate the new request.
  const intent = lower.replace(/\b(?:(?:which|that)\s+(?:is|was)\s+)?not\s+(?:part\s+of|included\s+in|covered\s+by)\s+(?:the\s+)?(?:original|existing)\s+(?:quote|scope|agreement)\b/g, "");
  const negatedRequest = /\b(?:no|not|without|don['’]t|do\s+not|cancel|remove|omit|exclud(?:e|es|ed|ing))\b/i.test(intent);
  const repairRequest = /\b(?:defects?|defective|faulty|repair(?:s|ing)?|rework|replac(?:e|ing|ement)|rectif(?:y|ication)|fix(?:ing)?|broken|flicker(?:s|ing)?|leak(?:s|ing)?|warranty|damaged?|poor\s+workmanship|not\s+working|doesn['’]t\s+work|does\s+not\s+work)\b/i.test(lower);
  const adding = /\b(?:add|install|include|fit|supply|provide)\b/i.test(intent);
  const quantityOrDimension = /\b(?:\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten)\s*(?:new\s+)?(?:led\s+)?(?:m|metres?|meters?|cm|mm|ft|feet|strips?|lights?|fixtures?|units?|points?)\b/i.test(lower);
  const another = /\b(?:extra|additional|another|more|new|different|extend|longer|larger|elsewhere)\b/i.test(intent);
  const positiveOriginal = project.deliverables.filter(item => !(lighting.test(item) && claimStatus(item) === "excluded"));
  const includedScope = [...positiveOriginal, ...paidChanges.map(change => `Paid change: ${change.title} — ${change.description}`)];
  const knownWords = new Set(includedScope.join(" ").toLowerCase().match(/[a-z0-9]+/g) || []);
  const requestWords = new Set("please can could would you we i the a an for in under with and of as already agreed quoted original quote scope install provide supply complete proceed delivery lighting lights kitchen".split(" "));
  const simpleKnownRequest = (intent.match(/[a-z0-9]+/g) || []).every(word => knownWords.has(word) || requestWords.has(word));
  const recordedLighting = originalIncludesLighting || paidIncludesLighting;
  const lightingClaims = [
    ...originalClaims.filter(item => claimStatus(item) === "included"),
    ...paidChanges.filter(change => lighting.test(change.title) && claimStatus(change.title) === "included").map(change => `${change.title} ${change.description}`),
  ].join(" ").toLowerCase();
  const requestedRooms = intent.match(/\b(?:kitchen|bedroom|bathroom|balcony|hallway|living[- ]room)\b/g) || [];
  const unknownLocation = requestedRooms.some(room => !lightingClaims.includes(room)) ||
    (/\bunder[- ](?:the\s+)?(?:wall\s+)?cabinets?\b/i.test(intent) && !/\bunder[- ](?:the\s+)?(?:wall\s+)?cabinets?\b/i.test(lightingClaims));
  const conflictingOriginal = originalIncludesLighting && originalExcludesLighting && !paidIncludesLighting;
  let classification: ScopeAnalysis["classification"] = "needs_review";
  if (!repairRequest && !negatedRequest && requestIncludesLighting) {
    if (!recordedLighting && !originalUnclearLighting && !paidMentionsLighting && adding && !quantityOrDimension) classification = "extra_work";
    else if (recordedLighting && !conflictingOriginal && !another && !quantityOrDimension && !unknownLocation && simpleKnownRequest) classification = "included";
  }
  const extra = classification === "extra_work";
  const included = classification === "included";
  const reasoning = repairRequest
    ? "This may be a defect, repair or correction of existing work. Confirm the original scope and responsibility before considering any additional charge."
    : negatedRequest
      ? "This message contains an exclusion, cancellation or unclear negative instruction. Clarify what the client wants before preparing additional work."
      : paidMentionsLighting && !included
        ? "A paid change already mentions lighting. Confirm its agreed quantity, location and completion before proposing another lighting charge."
        : extra
          ? originalExcludesLighting
            ? "The original quote excludes LED lighting, and the client is now asking to add it. The provider must confirm the work, price and any schedule impact before the client approves a change."
            : "The client is asking to add LED lighting that is not listed in the recorded scope or paid changes. Confirm the exact installation, price and any schedule impact before quoting."
          : included
            ? "Lighting appears in the recorded scope or a paid change. Confirm the agreed quantity and location; this message alone does not justify another charge."
            : "The recorded scope does not establish whether this request changes the agreed work, quantity or location. Clarify the request before proposing an additional charge.";
  return {
    request, classification,
    headline: extra ? "This request appears to add work" : included ? "This appears to fit the agreed scope" : "The work needs clarification",
    reasoning, included: includedScope, extra: extra ? [request] : [],
    suggestedTitle: requestIncludesLighting ? "Under-cabinet LED lighting" : "Additional renovation work",
    suggestedAmount: 5000,
    draftResponse: extra
      ? "Thanks for the request. I’ll confirm what this installation involves and prepare a separate price and any schedule impact for your approval before starting."
      : included
        ? "This appears to be covered by our recorded scope or a paid change. I’ll confirm the agreed quantity and location before proceeding."
        : "I’ll check the original agreement, paid changes and the work involved before confirming whether any additional work or cost is appropriate.",
    engine: "rules", createdAt: new Date().toISOString(),
  };
}

export function applyAction(
  project: Project,
  payload: Record<string, unknown>,
  role: "seller" | "buyer",
  previewAllowed: boolean,
): void {
  const action = cleanText(payload.action, "", 40);
  const buyerActions = ["approve_scope", "pay_preview", "approve_change"];
  if (role === "buyer" && !buyerActions.includes(action))
    throw new AppError(403, "Only the service provider can perform this action.");
  if (action === "approve_scope") {
    if (!project.scopeApprovedAt) {
      project.scopeApprovedAt = new Date().toISOString();
      project.timeline.push(
        event(
          "scope_approved",
          "Client approved the scope",
          "The agreed scope and price were acknowledged before payment.",
        ),
      );
    }
  } else if (action === "pay_preview") {
    if (!previewAllowed)
      throw new AppError(
        409,
        "Stripe test payments are enabled. Use secure Checkout to pay.",
      );
    if (payload.target !== "base" && payload.target !== "change")
      throw new AppError(400, "Choose the original package or change order.");
    const item = payable(project, payload.target, payload.changeId);
    applyPayment(project, item.targetId, item.amount, "preview");
  } else if (action === "propose_change") {
    if (!project.basePayment)
      throw new AppError(409, "Complete the package payment first.");
    if (currentChange(project))
      throw new AppError(
        409,
        "Complete the current change order before proposing another.",
      );
    const title = cleanText(
      payload.title,
      project.analysis?.suggestedTitle || (project.scenario === "renovation" ? "Additional renovation work" : "Additional design revisions"),
      140,
    );
    if (payload.scheduleImpact !== undefined && typeof payload.scheduleImpact !== "string")
      throw new AppError(400, "Enter the schedule impact as text.");
    const scheduleImpact = cleanText(payload.scheduleImpact, "", 300);
    const change: ChangeOrder = {
      id: crypto.randomUUID(),
      title,
      description: cleanText(
        payload.description,
        project.analysis?.request || "Additional work requested by the client.",
        2000,
      ),
      amount: amountCents(payload.amount),
      scheduleImpact,
      status: "proposed",
      createdAt: new Date().toISOString(),
      approvedAt: null,
      payment: null,
    };
    if (project.changes.length >= 20)
      throw new AppError(
        400,
        "This demo supports up to 20 change orders per project.",
      );
    project.changes.push(change);
    project.timeline.push(
      event(
        "proposal",
        "Change order sent for approval",
        `${title} · S$${(change.amount / 100).toFixed(2)}${scheduleImpact ? ` · Schedule impact: ${scheduleImpact}` : ""} · The client has not been charged.`,
      ),
    );
  } else if (action === "approve_change") {
    const change = currentChange(project);
    if (!change)
      throw new AppError(409, "There is no change order to approve.");
    if (typeof payload.changeId !== "string" || change.id !== payload.changeId)
      throw new AppError(
        409,
        "This quote has changed. Refresh and review the current change order before approving it.",
      );
    if (change.status === "proposed") {
      change.approvedAt = new Date().toISOString();
      change.status = "approved";
      project.timeline.push(
        event(
          "change_approved",
          "Client approved the extra work",
          `${change.title} · S$${(change.amount / 100).toFixed(2)}${change.scheduleImpact ? ` · Schedule impact: ${change.scheduleImpact}` : ""} · Payment is the next step.`,
        ),
      );
    }
  } else if (action === "deliver") {
    if (!project.basePayment)
      throw new AppError(409, "Complete payment before recording delivery.");
    if (
      project.timeline.filter((item) => item.type === "delivered").length >= 10
    )
      throw new AppError(
        429,
        "This demo project has reached its delivery update limit.",
      );
    const rawUrl = cleanText(payload.deliveryUrl, "", 1000);
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      throw new AppError(400, "Enter a complete HTTPS delivery link.");
    }
    if (url.protocol !== "https:" || url.username || url.password)
      throw new AppError(
        400,
        "Use an HTTPS link without embedded credentials.",
      );
    project.deliveryUrl = url.toString();
    project.timeline.push(
      event(
        "delivered",
        "Delivery link recorded",
        `The service provider recorded this delivery link: ${url.toString()}`,
      ),
    );
  } else {
    throw new AppError(400, "Choose a supported project action.");
  }
}

export function safeProject(
  project: Project,
  role: "seller" | "buyer",
): Project {
  if (role === "seller") return project;
  const { buyerToken: _token, ...publicProject } = project;
  return publicProject;
}

export async function hashToken(value: string): Promise<string> {
  const buffer = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function verifyStripeSignature(
  raw: string,
  signature: string | null,
  secret: string,
  now = Date.now(),
): Promise<boolean> {
  if (!signature || !secret) return false;
  const parts = signature.split(",").map((part) => part.split("="));
  const timestampString = parts.find(([key]) => key === "t")?.[1];
  const timestamp = Number(timestampString);
  if (
    !timestampString ||
    !Number.isFinite(timestamp) ||
    Math.abs(now / 1000 - timestamp) > 300
  )
    return false;
  const signatures = parts
    .filter(([key]) => key === "v1")
    .map(([, value]) => value);
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  for (const value of signatures) {
    if (!/^[a-f0-9]{64}$/i.test(value || "")) continue;
    const bytes = new Uint8Array(
      (value.match(/../g) || []).map((pair) => parseInt(pair, 16)),
    );
    if (
      await crypto.subtle.verify(
        "HMAC",
        key,
        bytes,
        new TextEncoder().encode(`${timestampString}.${raw}`),
      )
    )
      return true;
  }
  return false;
}
