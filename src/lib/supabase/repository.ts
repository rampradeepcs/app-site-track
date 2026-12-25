"use client";

/**
 * Repository layer — maps Postgres rows to the domain types the UI already
 * speaks, so screens are unchanged whether data comes from the local
 * store or from Supabase.
 *
 * Note what is deliberately absent: no `org_id` filters. Row-level security
 * applies them in the database, so a bug here cannot widen access — the
 * policy is the boundary, and these queries simply ask for what they need.
 */

import { slugify } from "../tenant";
import { requireSupabase } from "./client";
import type {
  AllowanceDecisionRow,
  AttendanceRow,
  CompRow,
  FoodRuleRow,
  InvoiceRow,
  LocationPointRow,
  OrgRow,
  PayPolicyRow,
  PayrollRunRow,
  PetrolRuleRow,
  PlanRow,
  ProjectRow,
  ShiftAssignmentRow,
  ShiftRow,
  TravelSessionRow,
  SubscriptionRow,
  UsageRow,
  UserRow,
  WorkUpdateRow,
  SupportTicketRow,
  PlatformAuditRow,
  PlatformSettingsRow,
  AuditLogRow,
  NotificationRow,
} from "./types";
import type { ProvisionResult, SignupPayload } from "./types";
import { activeCompanyId } from "../company";
import { thisDeviceEndpoint } from "../device-notifications";
import type {
  TenderBill,
  TenderDayLog,
  WorkTender,
  LabourTeam,
  LabourTeamMember,
  GroupAttendanceRecord,
  GroupAttendanceMember,
  ProjectNote,
  ProjectNoteAttachment,
  AllowanceDecision,
  Attendance,
  AttendanceMark,
  CompRecord,
  FoodRule,
  LocationPoint,
  PayPolicy,
  PayrollRun,
  PetrolRule,
  Project,
  ShiftAssignment,
  ShiftDef,
  TravelSession,
  User,
  Vehicle,
  WorkUpdate,
  AppNotification,
  AuditEntry,
} from "../types";
import type {
  Invoice,
  Organization,
  Plan,
  PlatformAuditEntry,
  PlatformSettings,
  Subscription,
  SupportTicket,
  UsageSnapshot,
} from "../saas-types";

const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) : 0);
const iso = (n: number) => new Date(n).toISOString();

/* ------------------------------------------------------------- mappers --- */

export function toUser(r: UserRow): User {
  return {
    vehicle: (r.vehicle as unknown as Vehicle) ?? undefined,
    id: r.id,
    orgId: r.org_id ?? "",
    name: r.name,
    employeeCode: r.employee_code,
    role: r.role,
    designation: r.designation,
    department: r.department,
    phone: r.phone ?? undefined,
    email: r.email ?? "",
    avatarHue: r.avatar_hue,
    photo: r.photo ?? undefined,
    status: r.status,
    projectIds: [],           // filled from project_members
    shiftStart: r.shift_start,
    shiftEnd: r.shift_end,
    joinedAt: ms(r.joined_at),
    supervisorRating: r.supervisor_rating ?? undefined,
    authProvider: r.auth_provider ?? undefined,
    emailVerified: r.email_verified ?? undefined,
    lastSignInAt: r.last_sign_in_at ? ms(r.last_sign_in_at) : undefined,
  };
}

export function toProject(r: ProjectRow): Project {
  const fence = r.geofence as unknown as Project["geofence"];
  return {
    id: r.id,
    orgId: r.org_id,
    kind: r.kind,
    trackingMode: r.tracking_mode,
    code: r.code,
    name: r.name,
    client: r.client,
    address: r.address,
    siteContact: r.site_contact,
    siteContactPhone: r.site_contact_phone,
    managerId: r.manager_id ?? "",
    startDate: r.start_date ?? "",
    endDate: r.end_date ?? "",
    status: r.status,
    description: r.description,
    location: r.location as unknown as Project["location"],
    geofence: { ...fence, kind: r.geofence_kind },
    zones: (r.zones ?? []) as unknown as Project["zones"],
    employeeIds: [],          // filled from project_members
    rules: (r.rules ?? {}) as unknown as Project["rules"],
    createdAt: ms(r.created_at),
  };
}

export function toAttendance(r: AttendanceRow): Attendance {
  return {
    id: r.id,
    employeeId: r.employee_id,
    projectId: r.project_id,
    date: r.date,
    checkIn: (r.check_in as unknown as AttendanceMark) ?? null,
    checkOut: (r.check_out as unknown as AttendanceMark) ?? null,
    workedMinutes: r.worked_minutes ?? undefined,
    distanceMeters: Number(r.distance_meters),
    status: r.status,
    autoClosed: r.auto_closed,
    events: (r.events ?? []) as unknown as Attendance["events"],
    breaks: (r.breaks ?? []) as unknown as Attendance["breaks"],
    shiftId: r.shift_id ?? undefined,
    overtime: (r.overtime as unknown as Attendance["overtime"]) ?? undefined,
    voiceNote: (r.voice_note as unknown as Attendance["voiceNote"]) ?? undefined,
  };
}

export function toPoint(r: LocationPointRow): LocationPoint {
  return {
    id: String(r.id),
    employeeId: r.employee_id,
    projectId: r.project_id,
    attendanceId: r.attendance_id,
    lat: r.lat,
    lng: r.lng,
    accuracy: r.accuracy,
    speed: r.speed,
    heading: r.heading,
    at: ms(r.at),
    queued: r.offline,
    segmentStart: r.segment_start || undefined,
    travelSessionId: r.travel_session_id ?? undefined,
  };
}

export function toWorkUpdate(r: WorkUpdateRow): WorkUpdate {
  const d = (r.detail ?? {}) as Record<string, string>;
  return {
    id: r.id,
    employeeId: r.employee_id,
    projectId: r.project_id,
    attendanceId: r.attendance_id ?? undefined,
    kind: r.kind as WorkUpdate["kind"],
    category: r.category as WorkUpdate["category"],
    description: r.description,
    completed: d.completed,
    inProgress: d.inProgress,
    blockers: d.blockers,
    materials: d.materials,
    safety: d.safety,
    tomorrow: d.tomorrow,
    photos: (r.photos ?? []) as string[],
    coords: (r.coords as unknown as WorkUpdate["coords"]) ?? undefined,
    place: r.place ?? undefined,
    date: r.date,
    at: ms(r.at),
    // Anything read back from Postgres is, by definition, synced.
    status: "synced",
  };
}

export function toOrg(r: OrgRow): Organization {
  return {
    id: r.id,
    name: r.name,
    code: r.code,
    slug: r.slug ?? undefined,
    industry: r.industry,
    website: r.website,
    contactName: r.contact_name,
    contactEmail: r.contact_email,
    contactPhone: r.contact_phone,
    country: r.country,
    timezone: r.timezone,
    status: r.status,
    billing: r.billing as unknown as Organization["billing"],
    branding: r.branding as unknown as Organization["branding"],
    suspendedReason: r.suspended_reason ?? undefined,
    createdAt: ms(r.created_at),
  };
}

export function toPlan(r: PlanRow): Plan {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    monthlyPrice: Number(r.monthly_price),
    annualPrice: Number(r.annual_price),
    currency: r.currency as Plan["currency"],
    trialDays: r.trial_days,
    limits: {
      employees: r.max_employees,
      managers: r.max_managers,
      projects: r.max_projects,
      storageGb: r.max_storage_gb,
      routeRetentionDays: r.route_retention_days,
      apiCallsPerMonth: r.api_calls_per_month,
    },
    features: r.features as unknown as Plan["features"],
    supportLevel: r.support_level as Plan["supportLevel"],
    archived: r.archived,
    createdAt: ms(r.created_at),
  };
}

export function toSubscription(r: SubscriptionRow): Subscription {
  return {
    id: r.id,
    orgId: r.org_id,
    planId: r.plan_id,
    status: r.status,
    cycle: r.cycle,
    startedAt: ms(r.started_at),
    trialEndsAt: r.trial_ends_at ? ms(r.trial_ends_at) : undefined,
    renewsAt: ms(r.renews_at),
    cancelledAt: r.cancelled_at ? ms(r.cancelled_at) : undefined,
    limitOverrides: (r.limit_overrides ?? {}) as Subscription["limitOverrides"],
    featureOverrides: (r.feature_overrides ?? {}) as Subscription["featureOverrides"],
    customPrice: r.custom_price ?? undefined,
    discountPercent: r.discount_percent ?? undefined,
    creditBalance: Number(r.credit_balance),
    onLimitReached: r.on_limit_reached as Subscription["onLimitReached"],
    notes: r.notes ?? undefined,
  };
}

export function toInvoice(r: InvoiceRow): Invoice {
  return {
    id: r.id,
    number: r.number,
    orgId: r.org_id,
    subscriptionId: r.subscription_id ?? "",
    amount: Number(r.amount),
    taxAmount: Number(r.tax_amount),
    currency: r.currency as Invoice["currency"],
    issuedAt: ms(r.issued_at),
    dueAt: ms(r.due_at),
    paidAt: r.paid_at ? ms(r.paid_at) : undefined,
    status: r.status,
    periodLabel: r.period_label,
    paymentMethod: r.payment_method,
    failureReason: r.failure_reason ?? undefined,
  };
}

export function toUsage(r: UsageRow): UsageSnapshot {
  return {
    orgId: r.org_id,
    month: r.month,
    employees: r.employees,
    activeEmployees: r.active_employees,
    managers: r.managers,
    projects: r.projects,
    storageGb: Number(r.storage_gb),
    checkIns: r.check_ins,
    trackingSessions: r.tracking_sessions,
    locationPoints: Number(r.location_points),
    workUpdates: r.work_updates,
    apiCalls: Number(r.api_calls),
    reportRuns: r.report_runs,
    activeManagerDays: r.active_manager_days,
    gpsErrors: r.gps_errors,
  };
}

export function toTicket(r: SupportTicketRow): SupportTicket {
  return {
    id: r.id,
    orgId: r.org_id,
    subject: r.subject,
    body: r.body,
    kind: r.kind,
    status: r.status,
    priority: r.priority as SupportTicket["priority"],
    openedAt: ms(r.opened_at),
    updatedAt: ms(r.updated_at),
    raisedBy: r.raised_by,
  };
}

export function toAudit(r: PlatformAuditRow): PlatformAuditEntry {
  return {
    id: r.id,
    at: ms(r.at),
    actorId: r.actor_id ?? "system",
    actorName: r.actor_name,
    orgId: r.org_id ?? undefined,
    action: r.action,
    target: r.target,
    previousValue: r.previous_value ?? undefined,
    newValue: r.new_value ?? undefined,
    detail: r.detail ?? undefined,
    ip: r.ip ?? undefined,
  };
}

/** Keys the database holds; the store lays them over its defaults. */
export function toSettings(r: PlatformSettingsRow): Partial<PlatformSettings> {
  return (r.settings ?? {}) as Partial<PlatformSettings>;
}

export function toAuditEntry(r: AuditLogRow): AuditEntry {
  return {
    id: r.id,
    at: ms(r.at),
    actorId: r.actor_id ?? "system",
    action: r.action,
    target: r.target,
    detail: r.detail ?? undefined,
  };
}

export function toNotification(r: NotificationRow): AppNotification {
  return {
    id: r.id,
    audience: r.audience,
    userId: r.user_id ?? undefined,
    kind: r.kind as AppNotification["kind"],
    title: r.title,
    body: r.body,
    at: ms(r.at),
    read: r.read,
    severity: r.severity as AppNotification["severity"],
    link: r.link ?? undefined,
  };
}

/* ---------------------------------------------------------------- reads --- */

/** Everything the client app needs for the signed-in tenant, in one round. */
export async function fetchWorkforce() {
  const sb = requireSupabase();
  const [users, projects, members, attendance, updates, audit, notifications] = await Promise.all([
    /*
     * The company's people, which does not include the ones it removed.
     *
     * Their rows stay — the attendance and payroll pointing at them are
     * this company's records, and the platform owner and the audit trail
     * can still reach them — but a revoked membership is not a colleague,
     * and leaving them in the workforce read would put them back on the
     * roster, the payroll run and the live board.
     */
    sb.from("users").select("*").neq("status", "revoked"),
    sb.from("projects").select("*"),
    sb.from("project_members").select("project_id,user_id"),
    sb.from("attendance").select("*").order("date", { ascending: false }).limit(2000),
    sb.from("work_updates").select("*").order("at", { ascending: false }).limit(500),
    // Admins see the company's trail; everyone else is answered with nothing,
    // which is the policy, not a failure.
    sb.from("audit_log").select("*").order("at", { ascending: false }).limit(500),
    // Alerts raised on any device in the company — a worker's phone raising a
    // geofence exit is only useful if the manager's phone hears about it.
    sb.from("notifications").select("*").order("at", { ascending: false }).limit(300),
  ]);
  /*
   * members.error belongs here and was missing. Its absence was not a
   * cosmetic gap: a failed read of project_members does not just leave
   * projectIds empty — it leaves every project's employeeIds empty too, and
   * the roster writer will happily send that emptiness back to Postgres the
   * next time anybody edits a roster. A read that fails has to stop the
   * hydration, not quietly hand back a company with nobody on any site.
   */
  const err =
    users.error ?? projects.error ?? members.error ?? attendance.error ??
    updates.error ?? audit.error ?? notifications.error;
  if (err) throw err;

  const mapped = {
    users: (users.data ?? []).map(toUser),
    projects: (projects.data ?? []).map(toProject),
    attendance: (attendance.data ?? []).map(toAttendance),
    updates: (updates.data ?? []).map(toWorkUpdate),
    audit: (audit.data ?? []).map(toAuditEntry),
    notifications: (notifications.data ?? []).map(toNotification),
  };
  // Re-hydrate the many-to-many both ways.
  for (const m of (members.data ?? []) as Array<{ project_id: string; user_id: string }>) {
    mapped.users.find((u) => u.id === m.user_id)?.projectIds.push(m.project_id);
    mapped.projects.find((p) => p.id === m.project_id)?.employeeIds.push(m.user_id);
  }
  return mapped;
}

/** Route for one shift — the heaviest read in the product, so it is scoped. */
export async function fetchTrail(attendanceId: string): Promise<LocationPoint[]> {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from("location_points")
    .select("*")
    .eq("attendance_id", attendanceId)
    .order("at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map(toPoint);
}

/** Platform-side state; RLS returns only this caller's slice. */
export async function fetchPlatform() {
  const sb = requireSupabase();
  const [orgs, plans, subs, invoices, usage, tickets, audit, settings] = await Promise.all([
    sb.from("organizations").select("*"),
    sb.from("plans").select("*"),
    sb.from("subscriptions").select("*"),
    sb.from("invoices").select("*").order("issued_at", { ascending: false }),
    // Measured, not recorded: the view counts people, check-ins, tracking
    // and updates from the operational tables at read time, so the figure
    // is never a snapshot nothing wrote — see *_usage_live.sql.
    sb.from("usage_live").select("*"),
    sb.from("support_tickets").select("*").order("opened_at", { ascending: false }),
    // The trail, newest first. RLS answers a client admin with nothing here,
    // which is right: the audit is the platform owner's.
    sb.from("platform_audit").select("*").order("at", { ascending: false }).limit(1000),
    sb.from("platform_settings").select("*").eq("id", 1).maybeSingle(),
  ]);
  const err =
    orgs.error ?? plans.error ?? subs.error ?? invoices.error ?? usage.error ??
    tickets.error ?? audit.error ?? settings.error;
  if (err) throw err;
  return {
    organizations: (orgs.data ?? []).map(toOrg),
    plans: (plans.data ?? []).map(toPlan),
    subscriptions: (subs.data ?? []).map(toSubscription),
    invoices: (invoices.data ?? []).map(toInvoice),
    usage: (usage.data ?? []).map(toUsage),
    tickets: (tickets.data ?? []).map(toTicket),
    platformAudit: (audit.data ?? []).map(toAudit),
    platformSettings: settings.data ? toSettings(settings.data as PlatformSettingsRow) : null,
  };
}

/* --------------------------------------------------- audit and alerts --- */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Append audit entries. Ids are minted on the device, so a retry is the same row, ignored. */
export async function insertAuditEntries(entries: AuditEntry[], orgId: string) {
  if (entries.length === 0) return;
  const sb = requireSupabase();
  const { error } = await sb.from("audit_log").upsert(
    entries.map((e) => ({
      id: e.id,
      org_id: orgId,
      actor_id: UUID_RE.test(e.actorId) ? e.actorId : null,
      action: e.action,
      target: e.target,
      detail: e.detail ?? null,
      at: iso(e.at),
    })) as never,
    { onConflict: "id", ignoreDuplicates: true },
  );
  // The trail is policy-gated; a refusal is the policy speaking, not a fault
  // to raise a banner over. The entry stays in the local view.
  if (error && error.code !== "42501") throw error;
}

export async function insertNotifications(rows: AppNotification[], orgId: string) {
  if (rows.length === 0) return;
  const sb = requireSupabase();
  const { error } = await sb.from("notifications").upsert(
    rows.map((n) => ({
      id: n.id,
      org_id: orgId,
      audience: n.audience,
      user_id: n.userId && UUID_RE.test(n.userId) ? n.userId : null,
      kind: n.kind,
      title: n.title,
      body: n.body,
      severity: n.severity,
      link: n.link ?? null,
      read: n.read,
      at: iso(n.at),
      // So the server does not push it back to this device, which has
      // already shown it (see the notifications fan-out migration).
      raised_on: thisDeviceEndpoint(),
    })) as never,
    { onConflict: "id", ignoreDuplicates: true },
  );
  // Tolerated exactly as insertAuditEntries above tolerates it, and for one
  // more reason: the caller now puts failed rows back to be retried, and a
  // policy refusal would be refused identically every time. It is also the
  // wrong thing to show a worker — the alert was raised on their phone
  // about something their manager needs.
  if (error && error.code !== "42501") throw error;
}

export async function markNotificationsReadRemote(audience: AppNotification["audience"], orgId: string) {
  const sb = requireSupabase();
  const { error } = await sb
    .from("notifications")
    .update({ read: true } as never)
    .eq("org_id", orgId)
    .eq("audience", audience)
    .eq("read", false);
  if (error) throw error;
}

/* ------------------------------------------------- the company's own list --- */

/** Whether each membership has a person behind it yet, by membership id. */
export interface MemberState {
  activated: boolean;
  invited: boolean;
  invitationId: string | null;
  invitedAt: string | null;
  lastSignInAt: string | null;
}

export async function fetchCompanyMembers(): Promise<Map<string, MemberState>> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc("company_members");
  if (error) throw error;
  const out = new Map<string, MemberState>();
  for (const r of data ?? []) {
    out.set(r.membership_id, {
      activated: r.activated,
      invited: r.invited,
      invitationId: r.invitation_id,
      invitedAt: r.invited_at,
      lastSignInAt: r.last_sign_in_at,
    });
  }
  return out;
}

export interface PendingInvitation {
  id: string;
  email: string;
  name: string;
  role: UserRow["role"];
  designation: string;
  department: string;
  project: string | null;
  invitedBy: string | null;
  createdAt: string;
  expiresAt: string;
  /** When the last letter went. Null on rows that predate resending. */
  lastSentAt: string | null;
  /** Past its expiry. Nothing flips the status, so this is computed. */
  expired: boolean;
  hasMembership: boolean;
}

/** Invitations this company has sent that nobody has answered yet. */
export async function fetchPendingInvitations(): Promise<PendingInvitation[]> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc("company_invitations_pending");
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id,
    email: r.email,
    name: r.name,
    role: r.role,
    designation: r.designation,
    department: r.department,
    project: r.project,
    invitedBy: r.invited_by,
    createdAt: r.created_at,
    expiresAt: r.expires_at,
    lastSentAt: r.last_sent_at ?? null,
    expired: !!r.expired,
    hasMembership: r.has_membership,
  }));
}

/**
 * Send an invitation again, when the first letter did not arrive.
 *
 * Two steps, and they are separate on purpose — the same bargain the original
 * invite makes. The RPC refreshes the expiry and records the send; the edge
 * function writes the letter. A mail that fails must not undo the refresh, and
 * "still invited, but we could not write to them again" is a true and useful
 * thing to be able to say.
 */
export async function resendInvitationRemote(
  id: string,
): Promise<{ id: string; email: string; name: string; mailed: boolean }> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc("resend_invitation", { p_id: id });
  if (error) throw error;
  const d = (data ?? {}) as Record<string, string>;

  let mailed = true;
  const org = activeCompanyId();
  if (org) {
    try {
      const sent = await inviteCrewRemote(org, [d.email]);
      mailed = sent.failed === 0;
    } catch (e) {
      mailed = false;
      console.warn("[workfence] resent invitation email failed:", e);
    }
  } else {
    mailed = false;
  }
  return { id: String(d.id), email: String(d.email), name: String(d.name ?? ""), mailed };
}

export async function cancelInvitationRemote(id: string): Promise<void> {
  const sb = requireSupabase();
  const { error } = await sb.rpc("cancel_invitation", { p_id: id });
  if (error) throw error;
}

/**
 * Change what the company calls itself.
 *
 * The name, and how to reach it. Not its status, slug or plan — those are
 * the commercial relationship, and belong to the platform rather than to
 * the company's own description of itself.
 */
export async function updateMyCompanyRemote(
  payload: Record<string, unknown>,
): Promise<Organization> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc("update_my_company", { payload: payload as never });
  if (error) throw error;
  return toOrg(data as unknown as OrgRow);
}

/* ------------------------------------------------------------ companies --- */

export interface CompanyMembership {
  orgId: string;
  name: string;
  slug: string;
  code: string;
  orgStatus: string;
  appName: string;
  logoText: string;
  accent: string;
  membershipId: string;
  role: UserRow["role"];
  status: string;
  employeeCode: string;
  designation: string;
  joinedAt: string;
  activeProjects: number;
  isActive: boolean;
}

/** Every company the signed-in person belongs to, the active one first. */
export async function fetchMyCompanies(): Promise<CompanyMembership[]> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc("my_companies");
  if (error) throw error;
  return (data ?? []).map((r) => ({
    orgId: r.org_id,
    name: r.name,
    slug: r.slug,
    code: r.code,
    orgStatus: r.org_status,
    appName: r.app_name ?? "Workfence",
    logoText: r.logo_text ?? "",
    accent: r.accent ?? "#000000",
    membershipId: r.membership_id,
    role: r.role,
    status: r.status,
    employeeCode: r.employee_code,
    designation: r.designation,
    joinedAt: r.joined_at,
    activeProjects: r.active_projects,
    isActive: r.is_active,
  }));
}

export interface CompanyInvitation {
  id: string;
  orgId: string;
  company: string;
  role: UserRow["role"];
  designation: string;
  department: string;
  project: string | null;
  invitedBy: string | null;
  createdAt: string;
  expiresAt: string;
}

export async function fetchMyInvitations(): Promise<CompanyInvitation[]> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc("my_invitations");
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id,
    orgId: r.org_id,
    company: r.company,
    role: r.role,
    designation: r.designation,
    department: r.department,
    project: r.project,
    invitedBy: r.invited_by,
    createdAt: r.created_at,
    expiresAt: r.expires_at,
  }));
}

export async function acceptInvitationRemote(id: string): Promise<{ orgId: string; membershipId: string; alreadyMember: boolean }> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc("accept_invitation", { p_id: id });
  if (error) throw error;
  const d = (data ?? {}) as Record<string, unknown>;
  return { orgId: String(d.orgId), membershipId: String(d.membershipId), alreadyMember: !!d.alreadyMember };
}

export async function declineInvitationRemote(id: string): Promise<void> {
  const sb = requireSupabase();
  const { error } = await sb.rpc("decline_invitation", { p_id: id });
  if (error) throw error;
}

export interface InviteMemberInput {
  email: string;
  name?: string;
  phone?: string;
  role?: UserRow["role"];
  department?: string;
  designation?: string;
  projectId?: string | null;
  shiftId?: string | null;
  employmentType?: string;
}

/** Admin or manager of the active company: ask somebody to join it. */
export async function inviteMemberRemote(input: InviteMemberInput): Promise<{ id: string; existingUser: boolean; email: string }> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc("invite_member", { payload: input as never });
  if (error) throw error;
  const d = (data ?? {}) as Record<string, unknown>;
  return { id: String(d.id), existingUser: !!d.existingUser, email: String(d.email) };
}

/** End somebody's membership in the active company. Their records stay. */
export async function removeMemberRemote(membershipId: string, reason?: string): Promise<void> {
  const sb = requireSupabase();
  const { error } = await sb.rpc("remove_member", { p_user: membershipId, ...(reason ? { p_reason: reason } : {}) });
  if (error) throw error;
}

export async function restoreMemberRemote(membershipId: string): Promise<void> {
  const sb = requireSupabase();
  const { error } = await sb.rpc("restore_member", { p_user: membershipId });
  if (error) throw error;
}

/** Found another company as an identity that already belongs to one. */
export async function createCompanyRemote(payload: Record<string, unknown>): Promise<ProvisionResult> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc("create_company", { payload: payload as never });
  if (error) throw error;
  return data as unknown as ProvisionResult;
}

/* -------------------------------------------------------------- welcome --- */

export interface WelcomeResult {
  sent: boolean;
  to?: string;
  reason?: string;
}

/**
 * Welcome the founder of a company that has just been created.
 *
 * Sent once. The function reads what the letter says from the database
 * rather than from here, and records the send in the company's audit trail,
 * so calling it twice puts one letter in an inbox.
 */
export async function sendWelcomeEmail(orgId: string): Promise<WelcomeResult> {
  const sb = requireSupabase();
  const { data, error } = await sb.functions.invoke<WelcomeResult>("welcome-email", {
    body: { orgId },
  });
  if (error) throw error;
  return data ?? { sent: false, reason: "no answer from the mail function" };
}

/* -------------------------------------------------------------- invites --- */

export interface InviteResult {
  invited: number;
  existing: number;
  failed: number;
  results: Array<{ email: string; status: string; detail?: string }>;
}

/**
 * Tell a company's crew they have been added.
 *
 * The mail is sent by an edge function, not from here: inviting somebody
 * creates an account, which is a service-role act, and this bundle is handed
 * to every user — a key in it is a key given away. The function checks the
 * caller administers the company and takes the addresses from that company's
 * own records, so the worst it can be asked to do is invite one's own crew.
 */
export async function inviteCrewRemote(
  orgId: string,
  emails?: string[],
): Promise<InviteResult> {
  const sb = requireSupabase();
  const { data, error } = await sb.functions.invoke<InviteResult>("invite-crew", {
    body: { orgId, ...(emails?.length ? { emails } : {}) },
  });
  if (error) throw error;
  return data ?? { invited: 0, existing: 0, failed: 0, results: [] };
}

/* ------------------------------------------------------------- welcome --- */

/** What a company says to somebody arriving in it for the first time. */
export interface WelcomeClaim {
  due: boolean;
  company: string;
  site: string;
  name: string;
  role: string;
}

/**
 * Claim the one-time welcome into the active company.
 *
 * The read and the claim are one call on purpose: two calls race, and the
 * loser greets somebody twice. `due: false` covers both "already welcomed"
 * and "no company to be welcomed into", because they mean the same thing
 * here — show nothing.
 */
export async function claimWelcomeRemote(): Promise<WelcomeClaim> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc("claim_welcome");
  if (error) throw error;
  const d = (data ?? {}) as Record<string, unknown>;
  return {
    due: !!d.due,
    company: String(d.company ?? ""),
    site: String(d.site ?? ""),
    name: String(d.name ?? ""),
    role: String(d.role ?? ""),
  };
}

/* ------------------------------------------------------- tenant + clients --- */

/** Name and branding of the company at a subdomain, or null. Anonymous. */
export async function fetchTenantBranding(slug: string): Promise<{
  slug: string; name: string; appName: string; accent?: string; logoText?: string; status: string;
} | null> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc("tenant_branding", { p_slug: slug });
  if (error) throw error;
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  return {
    slug: String(d.slug ?? slug),
    name: String(d.name ?? ""),
    appName: String(d.appName ?? "Workfence"),
    accent: typeof d.accent === "string" ? d.accent : undefined,
    logoText: typeof d.logoText === "string" ? d.logoText : undefined,
    status: String(d.status ?? "active"),
  };
}

/** Platform owner: create a client on the server, whole. */
export async function provisionClientRemote(payload: Record<string, unknown>): Promise<{
  orgId: string; userId: string; subscriptionId: string; code: string; slug: string;
}> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc("provision_client", { payload: payload as never });
  if (error) throw error;
  const d = (data ?? {}) as Record<string, string>;
  return { orgId: d.orgId, userId: d.userId, subscriptionId: d.subscriptionId, code: d.code, slug: d.slug };
}

/* ------------------------------------------------------- platform writes --- */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidOrNull = (v: string | undefined | null) => (v && UUID.test(v) ? v : null);

export async function upsertOrganization(o: Organization) {
  const sb = requireSupabase();
  const { error } = await sb.from("organizations").upsert({
    id: o.id,
    name: o.name,
    code: o.code,
    slug: o.slug ?? slugify(o.name),
    industry: o.industry,
    website: o.website,
    contact_name: o.contactName,
    contact_email: o.contactEmail,
    contact_phone: o.contactPhone,
    country: o.country,
    timezone: o.timezone,
    status: o.status,
    billing: o.billing as never,
    branding: o.branding as never,
    suspended_reason: o.suspendedReason ?? null,
    created_at: iso(o.createdAt),
  } as never);
  if (error) throw error;
}

export async function upsertPlan(p: Plan) {
  const sb = requireSupabase();
  const { error } = await sb.from("plans").upsert({
    id: p.id,
    name: p.name,
    description: p.description,
    monthly_price: p.monthlyPrice,
    annual_price: p.annualPrice,
    currency: p.currency,
    trial_days: p.trialDays,
    max_employees: p.limits.employees ?? null,
    max_managers: p.limits.managers ?? null,
    max_projects: p.limits.projects ?? null,
    max_storage_gb: p.limits.storageGb ?? null,
    route_retention_days: p.limits.routeRetentionDays ?? 30,
    api_calls_per_month: p.limits.apiCallsPerMonth ?? 0,
    features: p.features as never,
    support_level: p.supportLevel,
    archived: p.archived,
    created_at: iso(p.createdAt),
  } as never);
  if (error) throw error;
}

export async function upsertSubscription(x: Subscription) {
  const sb = requireSupabase();
  const { error } = await sb.from("subscriptions").upsert({
    id: x.id,
    org_id: x.orgId,
    plan_id: x.planId,
    status: x.status,
    cycle: x.cycle,
    started_at: iso(x.startedAt),
    trial_ends_at: x.trialEndsAt ? iso(x.trialEndsAt) : null,
    renews_at: iso(x.renewsAt),
    cancelled_at: x.cancelledAt ? iso(x.cancelledAt) : null,
    limit_overrides: x.limitOverrides as never,
    feature_overrides: x.featureOverrides as never,
    custom_price: x.customPrice ?? null,
    discount_percent: x.discountPercent ?? null,
    credit_balance: x.creditBalance,
    on_limit_reached: x.onLimitReached,
    notes: x.notes ?? null,
  } as never);
  if (error) throw error;
}

export async function upsertInvoice(i: Invoice) {
  const sb = requireSupabase();
  const { error } = await sb.from("invoices").upsert({
    id: i.id,
    number: i.number,
    org_id: i.orgId,
    subscription_id: uuidOrNull(i.subscriptionId),
    amount: i.amount,
    tax_amount: i.taxAmount,
    currency: i.currency,
    issued_at: iso(i.issuedAt),
    due_at: iso(i.dueAt),
    paid_at: i.paidAt ? iso(i.paidAt) : null,
    status: i.status,
    period_label: i.periodLabel,
    payment_method: i.paymentMethod,
    failure_reason: i.failureReason ?? null,
  } as never);
  if (error) throw error;
}

export async function upsertTicket(t: SupportTicket) {
  const sb = requireSupabase();
  const { error } = await sb.from("support_tickets").upsert({
    id: t.id,
    org_id: t.orgId,
    subject: t.subject,
    body: t.body,
    kind: t.kind,
    status: t.status,
    priority: t.priority,
    raised_by: t.raisedBy,
    opened_at: iso(t.openedAt),
    updated_at: iso(t.updatedAt),
  } as never);
  if (error) throw error;
}

/**
 * Append one audit entry. Only the platform owner may write the trail
 * (RLS), so a refusal is expected for anyone else and is not an error worth
 * showing — the entry stays in their local view and is dropped on the next
 * read, which is the right outcome for a record they were never allowed to
 * make.
 */
export async function insertPlatformAudit(e: PlatformAuditEntry) {
  const sb = requireSupabase();
  // Ids are minted on the device, so a retry after a dropped connection
  // presents the same row again; that is not a duplicate entry, it is the
  // same one, and is ignored.
  const { error } = await sb.from("platform_audit").upsert({
    id: e.id,
    at: iso(e.at),
    actor_id: uuidOrNull(e.actorId),
    actor_name: e.actorName,
    org_id: uuidOrNull(e.orgId),
    action: e.action,
    target: e.target,
    previous_value: e.previousValue ?? null,
    new_value: e.newValue ?? null,
    detail: e.detail ?? null,
    ip: e.ip ?? null,
  } as never, { onConflict: "id", ignoreDuplicates: true });
  if (error && error.code !== "42501") throw error;
}

export async function savePlatformSettings(settings: PlatformSettings) {
  const sb = requireSupabase();
  const { error } = await sb
    .from("platform_settings")
    .upsert({ id: 1, settings: settings as never } as never);
  if (error) throw error;
}

/* --------------------------------------------------------------- writes --- */

export async function insertCheckIn(a: {
  /** Minted by the client, so the shift has one identity in both places. */
  id: string;
  orgId: string;
  employeeId: string;
  projectId: string;
  date: string;
  mark: AttendanceMark;
  status: Attendance["status"];
  /** Shift in force when the day opened, so lateness is reproducible. */
  shiftId?: string;
}) {
  const sb = requireSupabase();
  // Upsert, not insert: a device that captured the shift offline and flushes
  // twice must not create a second row, and the table's (employee, date,
  // project) unique constraint would reject the retry as an error the worker
  // cannot act on.
  const { data, error } = await sb
    .from("attendance")
    .upsert({
      id: a.id,
      org_id: a.orgId,
      employee_id: a.employeeId,
      project_id: a.projectId,
      date: a.date,
      check_in: a.mark as never,
      status: a.status,
      /*
       * Only a real shift id goes in. The same guard insertNotifications
       * applies to user_id, and for the same reason: this app mints
       * synthetic ids for things that exist only in the client — a
       * fallback shift, a demo persona — and shift_id is a uuid with a
       * foreign key. One of those reaching here failed the entire
       * check-in, so a worker's shift went unrecorded because of a field
       * that was never required.
       */
      shift_id: a.shiftId && UUID_RE.test(a.shiftId) ? a.shiftId : null,
    } as never)
    .select()
    .single();
  if (error) throw error;
  return toAttendance(data as AttendanceRow);
}

export async function insertCheckOut(
  attendanceId: string,
  patch: {
    mark: AttendanceMark;
    workedMinutes: number;
    distanceMeters: number;
    status: Attendance["status"];
    breaks?: Attendance["breaks"];
    overtime?: Attendance["overtime"];
    voiceNote?: Attendance["voiceNote"];
  },
) {
  const sb = requireSupabase();
  const { error } = await sb
    .from("attendance")
    .update({
      check_out: patch.mark as never,
      worked_minutes: patch.workedMinutes,
      distance_meters: patch.distanceMeters,
      status: patch.status,
      breaks: (patch.breaks ?? []) as never,
      overtime: (patch.overtime ?? null) as never,
      voice_note: (patch.voiceNote ?? null) as never,
    })
    .eq("id", attendanceId);
  if (error) throw error;
}

/** Breaks are written as they happen, so an interrupted shift keeps them. */
export async function updateBreaks(
  attendanceId: string,
  breaks: Attendance["breaks"],
) {
  const sb = requireSupabase();
  const { error } = await sb
    .from("attendance")
    .update({ breaks: (breaks ?? []) as never })
    .eq("id", attendanceId);
  if (error) throw error;
}

/** Overtime approval, rejection or an edited duration. */
export async function updateOvertime(
  attendanceId: string,
  overtime: Attendance["overtime"],
) {
  const sb = requireSupabase();
  const { error } = await sb
    .from("attendance")
    .update({ overtime: (overtime ?? null) as never })
    .eq("id", attendanceId);
  if (error) throw error;
}

/**
 * Location points are written in batches rather than one-per-fix: a shift
 * produces thousands, and batching is what keeps ingestion affordable and
 * lets an offline device flush its outbox in a single round trip.
 */
export async function insertPoints(points: LocationPoint[], orgId: string) {
  if (points.length === 0) return;
  const sb = requireSupabase();
  const { error } = await sb.from("location_points").insert(
    points.map((p) => ({
      org_id: orgId,
      attendance_id: p.attendanceId,
      employee_id: p.employeeId,
      project_id: p.projectId,
      lat: p.lat,
      lng: p.lng,
      accuracy: p.accuracy,
      speed: p.speed,
      heading: p.heading,
      at: iso(p.at),
      offline: p.queued ?? false,
      segment_start: p.segmentStart ?? false,
      travel_session_id: p.travelSessionId ?? null,
    })),
  );
  if (error) throw error;
}

export async function insertWorkUpdate(u: WorkUpdate, orgId: string) {
  const sb = requireSupabase();
  const { error } = await sb.from("work_updates").insert({
    org_id: orgId,
    employee_id: u.employeeId,
    project_id: u.projectId,
    attendance_id: u.attendanceId ?? null,
    kind: u.kind,
    category: u.category,
    description: u.description,
    detail: {
      completed: u.completed,
      inProgress: u.inProgress,
      blockers: u.blockers,
      materials: u.materials,
      safety: u.safety,
      tomorrow: u.tomorrow,
    } as never,
    photos: (u.photos ?? []) as never,
    coords: (u.coords ?? null) as never,
    place: u.place ?? null,
    date: u.date,
    at: iso(u.at),
  });
  if (error) throw error;
}

/**
 * Self-serve signup.
 *
 * One RPC rather than a series of inserts, because the tenant it creates is
 * the thing every RLS policy resolves *through*: until the organisation and
 * the admin row exist, the caller belongs nowhere and no policy can admit
 * their writes. The database function is the only place that can create both,
 * and it does so in one transaction — see the migration for why a
 * half-provisioned company is the failure worth designing against.
 */
export async function provisionCompanyRemote(
  payload: SignupPayload,
): Promise<ProvisionResult> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc("provision_company", { payload });
  if (error) throw error;
  return data as ProvisionResult;
}

/**
 * Create or update one person.
 *
 * The id is generated by the client, not the database. Every record that can
 * be persisted is minted as a UUID up front, so the row a manager just added
 * has the same identity in this browser and in Postgres — and anything
 * pointing at it (a shift, a trail, a project membership) does not have to be
 * rewritten once the server answers.
 */
export async function upsertUser(u: User, orgId: string) {
  const sb = requireSupabase();
  const { error } = await sb.from("users").upsert({
    id: u.id,
    org_id: orgId,
    name: u.name,
    employee_code: u.employeeCode,
    role: u.role,
    designation: u.designation,
    department: u.department,
    phone: u.phone,
    email: u.email ?? null,
    avatar_hue: u.avatarHue,
    photo: u.photo ?? null,
    status: u.status,
    vehicle: (u.vehicle ?? null) as never,
    shift_start: u.shiftStart,
    shift_end: u.shiftEnd,
    joined_at: iso(u.joinedAt),
  } as never);
  if (error) throw error;
}

/**
 * Delete a person's record.
 *
 * The database cascades: attendance, tracking, pay, updates and travel go
 * with them, which is what "delete" has to mean for it to mean anything.
 * It refuses when they authored site notes or captures — those keep their
 * author — and the refusal is turned into a sentence the owner can act on.
 */
export async function deleteUser(userId: string) {
  const sb = requireSupabase();
  const { error } = await sb.from("users").delete().eq("id", userId);
  if (error) {
    if (error.code === "23503") {
      throw new Error(
        "They authored site notes or attendance captures, which keep their author. Deactivate them instead.",
      );
    }
    throw error;
  }
}

export async function upsertProject(p: Project) {
  const sb = requireSupabase();
  const { error } = await sb.from("projects").upsert({
    id: p.id,
    org_id: p.orgId,
    kind: p.kind,
    tracking_mode: p.trackingMode,
    travel_tracking: p.travelTracking ?? false,
    code: p.code,
    name: p.name,
    client: p.client,
    address: p.address,
    site_contact: p.siteContact,
    site_contact_phone: p.siteContactPhone,
    manager_id: p.managerId || null,
    start_date: p.startDate || null,
    end_date: p.endDate || null,
    status: p.status,
    description: p.description,
    location: p.location as never,
    geofence_kind: p.geofence.kind,
    geofence: p.geofence as never,
    zones: p.zones as never,
    rules: p.rules as never,
  } as never);
  if (error) throw error;
}

/**
 * Make the roster of a project match `userIds` exactly.
 *
 * The work happens in `set_project_members`, in one statement, rather than
 * here as a delete followed by an insert. That used to read as stating the
 * intent — this is the roster now — but the intent was only ever as good as
 * the list the browser was holding, and a list assembled from state that had
 * not finished loading deleted people and did not put them back.
 *
 * It also had a gap between the two statements. A failure there left the
 * project with nobody on it, which is a sentence no crew should have to hear
 * from a database.
 */
export async function replaceProjectMembers(
  projectId: string,
  userIds: string[],
  // Kept for the call sites; the function reads the project's own company,
  // which is the one that must own the rows.
  _orgId?: string,
): Promise<{ added: number; removed: number }> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc("set_project_members", {
    p_project: projectId,
    p_users: userIds,
  });
  if (error) throw error;
  const d = (data ?? {}) as Record<string, unknown>;
  return { added: Number(d.added ?? 0), removed: Number(d.removed ?? 0) };
}

/* ------------------ shifts, payroll, travel, allowances (mappers) -------- */

export function toShift(r: ShiftRow): ShiftDef {
  return {
    id: r.id,
    orgId: r.org_id,
    name: r.name,
    code: r.code,
    kind: r.kind,
    startMinute: r.start_minute,
    endMinute: r.end_minute,
    requiredMinutes: r.required_minutes,
    graceMinutes: r.grace_minutes,
    breakRules: (r.break_rules ?? []) as unknown as ShiftDef["breakRules"],
    maxBreaksPerShift: r.max_breaks_per_shift,
    minBreakMinutes: r.min_break_minutes,
    maxBreakMinutes: r.max_break_minutes,
    employeeBreaksAllowed: r.employee_breaks_allowed,
    breakApprovalRequired: r.break_approval_required,
    overtime: r.overtime as unknown as ShiftDef["overtime"],
    workingDays: r.working_days,
    projectIds: r.project_ids,
    status: r.status,
    createdAt: ms(r.created_at),
  };
}

export function toShiftAssignment(r: ShiftAssignmentRow): ShiftAssignment {
  return {
    id: r.id,
    employeeId: r.employee_id,
    shiftId: r.shift_id,
    effectiveFrom: r.effective_from,
    assignedBy: r.assigned_by ?? "",
    at: ms(r.at),
  };
}

export function toComp(r: CompRow): CompRecord {
  return {
    id: r.id,
    employeeId: r.employee_id,
    type: r.type,
    amount: Number(r.amount),
    effectiveFrom: r.effective_from,
    workingDaysPerMonth: r.working_days_per_month,
    standardDayMinutes: r.standard_day_minutes,
    note: r.note ?? undefined,
    setBy: r.set_by ?? "",
    at: ms(r.at),
  };
}

export function toPayPolicy(r: PayPolicyRow): PayPolicy {
  return {
    lateDeduction: r.late_deduction as PayPolicy["lateDeduction"],
    latePerMinuteRate: Number(r.late_per_minute_rate),
    lateFixedAmount: Number(r.late_fixed_amount),
    earlyOutDeduction: r.early_out_deduction as PayPolicy["earlyOutDeduction"],
    earlyPerMinuteRate: Number(r.early_per_minute_rate),
    earlyFixedAmount: Number(r.early_fixed_amount),
    absenceDeduction: r.absence_deduction as PayPolicy["absenceDeduction"],
    excessBreakUnpaid: r.excess_break_unpaid,
    managerSeesSalary: r.manager_sees_salary,
  };
}

export function toPayrollRun(r: PayrollRunRow): PayrollRun {
  return {
    id: r.id,
    orgId: r.org_id,
    month: r.month,
    status: r.status,
    adjustments: (r.adjustments ?? []) as unknown as PayrollRun["adjustments"],
    approvedBy: r.approved_by ?? undefined,
    approvedAt: r.approved_at ? ms(r.approved_at) : undefined,
    lockedAt: r.locked_at ? ms(r.locked_at) : undefined,
  };
}

export function toTravelSession(r: TravelSessionRow): TravelSession {
  return {
    id: r.id,
    employeeId: r.employee_id,
    projectId: r.project_id,
    attendanceId: r.attendance_id ?? undefined,
    date: r.date,
    start: r.start_anchor as unknown as TravelSession["start"],
    end: (r.end_anchor as unknown as TravelSession["end"]) ?? undefined,
    purpose: r.purpose as TravelSession["purpose"],
    note: r.note ?? undefined,
    vehicleType: r.vehicle_type,
    distanceMeters: Number(r.distance_meters),
    approvedMeters:
      r.approved_meters === null ? undefined : Number(r.approved_meters),
    flags: (r.flags ?? []) as unknown as TravelSession["flags"],
    status: r.status,
    decidedBy: r.decided_by ?? undefined,
    decidedAt: r.decided_at ? ms(r.decided_at) : undefined,
    decisionNote: r.decision_note ?? undefined,
    selfie: r.selfie ?? undefined,
  };
}

export function toPetrolRule(r: PetrolRuleRow): PetrolRule {
  return {
    id: r.id,
    orgId: r.org_id,
    name: r.name,
    vehicleType: r.vehicle_type,
    ratePerKm: Number(r.rate_per_km),
    maxDailyKm: r.max_daily_km === null ? null : Number(r.max_daily_km),
    maxDailyAmount:
      r.max_daily_amount === null ? null : Number(r.max_daily_amount),
    approval: r.approval,
    projectIds: r.project_ids,
    employeeIds: r.employee_ids,
    effectiveFrom: r.effective_from,
    status: r.status,
    createdAt: ms(r.created_at),
  };
}

export function toFoodRule(r: FoodRuleRow): FoodRule {
  return {
    id: r.id,
    orgId: r.org_id,
    name: r.name,
    meal: r.meal as FoodRule["meal"],
    startMinute: r.start_minute,
    endMinute: r.end_minute,
    trigger: r.trigger_event as FoodRule["trigger"],
    amount: Number(r.amount),
    projectIds: r.project_ids,
    employeeIds: r.employee_ids,
    shiftIds: r.shift_ids,
    approval: r.approval,
    effectiveFrom: r.effective_from,
    status: r.status,
    createdAt: ms(r.created_at),
  };
}

export function toAllowanceDecision(r: AllowanceDecisionRow): AllowanceDecision {
  return {
    id: r.id,
    employeeId: r.employee_id,
    date: r.date,
    ruleId: r.rule_id,
    status: r.status,
    by: r.decided_by ?? "",
    at: ms(r.at),
    note: r.note ?? undefined,
  };
}

/* --------------------------------------------------------------- reads --- */

/**
 * The shift → payroll → allowance half of a tenant's data.
 *
 * Split from `fetchWorkforce` because RLS may legitimately answer parts of it
 * with nothing: a manager reading an organisation whose pay policy withholds
 * salary gets an empty `comp`, and that is a correct answer, not a failure.
 * Each result is therefore taken on its own rather than one error voiding the
 * whole round.
 */
export async function fetchOperations() {
  const sb = requireSupabase();
  const [
    shifts,
    assignments,
    comp,
    policy,
    runs,
    travel,
    petrol,
    food,
    decisions,
  ] = await Promise.all([
    sb.from("shifts").select("*"),
    sb.from("shift_assignments").select("*"),
    sb.from("compensation").select("*"),
    sb.from("pay_policies").select("*").maybeSingle(),
    sb.from("payroll_runs").select("*"),
    sb.from("travel_sessions").select("*").order("date", { ascending: false }).limit(2000),
    sb.from("petrol_rules").select("*"),
    sb.from("food_rules").select("*"),
    sb.from("allowance_decisions").select("*").limit(2000),
  ]);
  return {
    shifts: (shifts.data ?? []).map(toShift),
    shiftAssignments: (assignments.data ?? []).map(toShiftAssignment),
    comp: (comp.data ?? []).map(toComp),
    payPolicy: policy.data ? toPayPolicy(policy.data as PayPolicyRow) : null,
    payrollRuns: (runs.data ?? []).map(toPayrollRun),
    travelSessions: (travel.data ?? []).map(toTravelSession),
    petrolRules: (petrol.data ?? []).map(toPetrolRule),
    foodRules: (food.data ?? []).map(toFoodRule),
    allowanceDecisions: (decisions.data ?? []).map(toAllowanceDecision),
  };
}

/* -------------------------------------------------------------- writes --- */

export async function upsertShift(sh: ShiftDef) {
  const sb = requireSupabase();
  const { error } = await sb.from("shifts").upsert({
    id: sh.id,
    org_id: sh.orgId,
    name: sh.name,
    code: sh.code,
    kind: sh.kind,
    start_minute: sh.startMinute,
    end_minute: sh.endMinute,
    required_minutes: sh.requiredMinutes,
    grace_minutes: sh.graceMinutes,
    break_rules: sh.breakRules as never,
    max_breaks_per_shift: sh.maxBreaksPerShift,
    min_break_minutes: sh.minBreakMinutes,
    max_break_minutes: sh.maxBreakMinutes,
    employee_breaks_allowed: sh.employeeBreaksAllowed,
    break_approval_required: sh.breakApprovalRequired,
    overtime: sh.overtime as never,
    working_days: sh.workingDays,
    project_ids: sh.projectIds,
    status: sh.status,
  } as never);
  if (error) throw error;
}

export async function insertShiftAssignments(
  rows: ShiftAssignment[],
  orgId: string,
) {
  if (rows.length === 0) return;
  const sb = requireSupabase();
  const { error } = await sb.from("shift_assignments").insert(
    rows.map((a) => ({
      id: a.id,
      org_id: orgId,
      employee_id: a.employeeId,
      shift_id: a.shiftId,
      effective_from: a.effectiveFrom,
      assigned_by: a.assignedBy || null,
    })) as never,
  );
  if (error) throw error;
}

/** Salary is insert-only: a revision is a new row, never an edit. */
export async function insertComp(c: CompRecord, orgId: string) {
  const sb = requireSupabase();
  const { error } = await sb.from("compensation").insert({
    id: c.id,
    org_id: orgId,
    employee_id: c.employeeId,
    type: c.type,
    amount: c.amount,
    effective_from: c.effectiveFrom,
    working_days_per_month: c.workingDaysPerMonth,
    standard_day_minutes: c.standardDayMinutes,
    note: c.note ?? null,
    set_by: c.setBy || null,
  } as never);
  if (error) throw error;
}

export async function upsertPayPolicy(p: PayPolicy, orgId: string) {
  const sb = requireSupabase();
  const { error } = await sb.from("pay_policies").upsert({
    org_id: orgId,
    late_deduction: p.lateDeduction,
    late_per_minute_rate: p.latePerMinuteRate,
    late_fixed_amount: p.lateFixedAmount,
    early_out_deduction: p.earlyOutDeduction,
    early_per_minute_rate: p.earlyPerMinuteRate,
    early_fixed_amount: p.earlyFixedAmount,
    absence_deduction: p.absenceDeduction,
    excess_break_unpaid: p.excessBreakUnpaid,
    manager_sees_salary: p.managerSeesSalary,
    updated_at: new Date().toISOString(),
  } as never);
  if (error) throw error;
}

export async function upsertPayrollRun(r: PayrollRun) {
  const sb = requireSupabase();
  const { error } = await sb.from("payroll_runs").upsert(
    {
      id: r.id,
      org_id: r.orgId,
      month: r.month,
      status: r.status,
      adjustments: r.adjustments as never,
      approved_by: r.approvedBy ?? null,
      approved_at: r.approvedAt ? iso(r.approvedAt) : null,
      locked_at: r.lockedAt ? iso(r.lockedAt) : null,
    } as never,
    { onConflict: "org_id,month" },
  );
  if (error) throw error;
}

export async function upsertTravelSession(t: TravelSession, orgId: string) {
  const sb = requireSupabase();
  const { error } = await sb.from("travel_sessions").upsert({
    id: t.id,
    org_id: orgId,
    employee_id: t.employeeId,
    project_id: t.projectId,
    attendance_id: t.attendanceId ?? null,
    date: t.date,
    start_anchor: t.start as never,
    end_anchor: (t.end ?? null) as never,
    purpose: t.purpose,
    note: t.note ?? null,
    vehicle_type: t.vehicleType,
    distance_meters: t.distanceMeters,
    approved_meters: t.approvedMeters ?? null,
    flags: t.flags as never,
    status: t.status,
    decided_by: t.decidedBy ?? null,
    decided_at: t.decidedAt ? iso(t.decidedAt) : null,
    decision_note: t.decisionNote ?? null,
    selfie: t.selfie ?? null,
  } as never);
  if (error) throw error;
}

export async function upsertPetrolRule(r: PetrolRule) {
  const sb = requireSupabase();
  const { error } = await sb.from("petrol_rules").upsert({
    id: r.id,
    org_id: r.orgId,
    name: r.name,
    vehicle_type: r.vehicleType,
    rate_per_km: r.ratePerKm,
    max_daily_km: r.maxDailyKm,
    max_daily_amount: r.maxDailyAmount,
    approval: r.approval,
    project_ids: r.projectIds,
    employee_ids: r.employeeIds,
    effective_from: r.effectiveFrom,
    status: r.status,
  } as never);
  if (error) throw error;
}

export async function upsertFoodRule(r: FoodRule) {
  const sb = requireSupabase();
  const { error } = await sb.from("food_rules").upsert({
    id: r.id,
    org_id: r.orgId,
    name: r.name,
    meal: r.meal,
    start_minute: r.startMinute,
    end_minute: r.endMinute,
    trigger_event: r.trigger,
    amount: r.amount,
    project_ids: r.projectIds,
    employee_ids: r.employeeIds,
    shift_ids: r.shiftIds,
    approval: r.approval,
    effective_from: r.effectiveFrom,
    status: r.status,
  } as never);
  if (error) throw error;
}

export async function insertAllowanceDecision(
  d: AllowanceDecision,
  orgId: string,
) {
  const sb = requireSupabase();
  const { error } = await sb.from("allowance_decisions").insert({
    id: d.id,
    org_id: orgId,
    employee_id: d.employeeId,
    date: d.date,
    rule_id: d.ruleId,
    status: d.status,
    decided_by: d.by || null,
    note: d.note ?? null,
  } as never);
  if (error) throw error;
}

/* ------------------------------------------- labour teams, captures, notes */

/*
 * The team-based half of the product.
 *
 * Same bargain as everything above: ids are minted on the client, so an
 * optimistic write and its row have one identity in both places, and a
 * failed push is reported rather than swallowed. No `org_id` filters on
 * reads — row-level security applies them in the database, and the policy
 * is the boundary.
 */

export async function upsertLabourTeam(t: LabourTeam) {
  const sb = requireSupabase();
  const { error } = await sb.from("labour_teams").upsert({
    id: t.id,
    org_id: t.orgId,
    project_id: t.projectId,
    name: t.name,
    type: t.type,
    code: t.code,
    leader_id: t.leaderId ?? null,
    site_engineer_id: t.siteEngineerId ?? null,
    supervisor_id: t.supervisorId ?? null,
    description: t.description ?? null,
    status: t.status,
    start_date: t.startDate ?? null,
    end_date: t.endDate ?? null,
    work_zone_id: t.workZoneId ?? null,
    shift_id: t.shiftId ?? null,
    notes: t.notes ?? null,
    updated_at: new Date(t.updatedAt).toISOString(),
  } as never);
  if (error) throw error;
}

export async function upsertTeamMembers(rows: LabourTeamMember[]) {
  if (rows.length === 0) return;
  const sb = requireSupabase();
  const { error } = await sb.from("labour_team_members").upsert(
    rows.map((m) => ({
      id: m.id,
      org_id: m.orgId,
      team_id: m.teamId,
      employee_id: m.employeeId,
      joined_at: new Date(m.joinedAt).toISOString(),
      left_at: m.leftAt ? new Date(m.leftAt).toISOString() : null,
      status: m.status,
      transferred_to_team_id: m.transferredToTeamId ?? null,
    })) as never,
  );
  if (error) throw error;
}

export async function insertGroupAttendance(
  record: GroupAttendanceRecord,
  members: GroupAttendanceMember[],
) {
  const sb = requireSupabase();
  const { error } = await sb.from("group_attendance").insert({
    id: record.id,
    org_id: record.orgId,
    project_id: record.projectId,
    team_id: record.teamId,
    shift_id: record.shiftId ?? null,
    site_engineer_id: record.siteEngineerId,
    photos: record.photos as never,
    captured_at: new Date(record.capturedAt).toISOString(),
    lat: record.coords?.lat ?? null,
    lng: record.coords?.lng ?? null,
    geofence_status: record.geofenceStatus,
    face_count: record.faceCount,
    matched_count: record.matchedCount,
    status: record.status,
    confirmed_by: record.confirmedBy ?? null,
    confirmed_at: record.confirmedAt ? new Date(record.confirmedAt).toISOString() : null,
    note: record.note ?? null,
  } as never);
  if (error) throw error;

  if (members.length === 0) return;
  const { error: memberError } = await sb.from("group_attendance_members").insert(
    members.map((m) => ({
      id: m.id,
      org_id: m.orgId,
      group_attendance_id: m.groupAttendanceId,
      employee_id: m.employeeId,
      detection_status: m.detectionStatus,
      match_status: m.matchStatus,
      attendance_status: m.attendanceStatus,
      review_status: m.reviewStatus,
      distance: m.distance ?? null,
      attendance_id: m.attendanceId ?? null,
    })) as never,
  );
  if (memberError) throw memberError;
}

export async function upsertProjectNote(n: ProjectNote) {
  const sb = requireSupabase();
  const { error } = await sb.from("project_notes").upsert({
    id: n.id,
    org_id: n.orgId,
    project_id: n.projectId,
    author_id: n.authorId,
    title: n.title,
    body: n.body,
    category: n.category,
    priority: n.priority,
    visibility: n.visibility,
    visible_to: n.visibleTo ?? [],
    status: n.status,
    due_date: n.dueDate ?? null,
    remind_at: n.remindAt ? new Date(n.remindAt).toISOString() : null,
    reminder_sent: n.reminderSent ?? false,
    pinned: n.pinned,
    lat: n.coords?.lat ?? null,
    lng: n.coords?.lng ?? null,
    updated_at: new Date(n.updatedAt).toISOString(),
  } as never);
  if (error) throw error;
}

export async function deleteProjectNote(noteId: string) {
  const sb = requireSupabase();
  const { error } = await sb.from("project_notes").delete().eq("id", noteId);
  if (error) throw error;
}

export async function insertNoteAttachment(a: ProjectNoteAttachment) {
  const sb = requireSupabase();
  const { error } = await sb.from("project_note_attachments").insert({
    id: a.id,
    org_id: a.orgId,
    note_id: a.noteId,
    file: a.file,
    name: a.name,
    type: a.type,
    size: a.size,
    created_by: a.createdBy,
  } as never);
  if (error) throw error;
}

export async function deleteNoteAttachment(attachmentId: string) {
  const sb = requireSupabase();
  const { error } = await sb.from("project_note_attachments").delete().eq("id", attachmentId);
  if (error) throw error;
}

/** Everything team-shaped for one tenant, in the shapes the UI speaks. */
export async function fetchTeamWorld(): Promise<{
  labourTeams: LabourTeam[];
  teamMembers: LabourTeamMember[];
  groupAttendance: GroupAttendanceRecord[];
  groupAttendanceMembers: GroupAttendanceMember[];
  projectNotes: ProjectNote[];
  noteAttachments: ProjectNoteAttachment[];
}> {
  const sb = requireSupabase();
  const [teams, members, captures, captureMembers, notes, attachments] =
    await Promise.all([
      sb.from("labour_teams").select("*"),
      sb.from("labour_team_members").select("*"),
      sb.from("group_attendance").select("*").order("captured_at", { ascending: false }),
      sb.from("group_attendance_members").select("*"),
      sb.from("project_notes").select("*").order("created_at", { ascending: false }),
      sb.from("project_note_attachments").select("*"),
    ]);

  for (const r of [teams, members, captures, captureMembers, notes, attachments]) {
    if (r.error) throw r.error;
  }

  const ms = (v: string | null | undefined) => (v ? new Date(v).getTime() : undefined);

  return {
    labourTeams: (teams.data ?? []).map((r: Record<string, unknown>) => ({
      id: r.id as string,
      orgId: r.org_id as string,
      projectId: r.project_id as string,
      name: r.name as string,
      type: r.type as string,
      code: r.code as string,
      leaderId: (r.leader_id as string) ?? undefined,
      siteEngineerId: (r.site_engineer_id as string) ?? undefined,
      supervisorId: (r.supervisor_id as string) ?? undefined,
      description: (r.description as string) ?? undefined,
      status: r.status as LabourTeam["status"],
      startDate: (r.start_date as string) ?? undefined,
      endDate: (r.end_date as string) ?? undefined,
      workZoneId: (r.work_zone_id as string) ?? undefined,
      shiftId: (r.shift_id as string) ?? undefined,
      notes: (r.notes as string) ?? undefined,
      createdAt: ms(r.created_at as string) ?? Date.now(),
      updatedAt: ms(r.updated_at as string) ?? Date.now(),
    })),
    teamMembers: (members.data ?? []).map((r: Record<string, unknown>) => ({
      id: r.id as string,
      orgId: r.org_id as string,
      teamId: r.team_id as string,
      employeeId: r.employee_id as string,
      joinedAt: ms(r.joined_at as string) ?? Date.now(),
      leftAt: ms(r.left_at as string | null),
      status: r.status as LabourTeamMember["status"],
      transferredToTeamId: (r.transferred_to_team_id as string) ?? undefined,
    })),
    groupAttendance: (captures.data ?? []).map((r: Record<string, unknown>) => ({
      id: r.id as string,
      orgId: r.org_id as string,
      projectId: r.project_id as string,
      teamId: r.team_id as string,
      shiftId: (r.shift_id as string) ?? undefined,
      siteEngineerId: r.site_engineer_id as string,
      photos: (r.photos as string[]) ?? [],
      capturedAt: ms(r.captured_at as string) ?? Date.now(),
      coords:
        r.lat != null && r.lng != null
          ? { lat: r.lat as number, lng: r.lng as number }
          : undefined,
      geofenceStatus: r.geofence_status as GroupAttendanceRecord["geofenceStatus"],
      faceCount: (r.face_count as number) ?? 0,
      matchedCount: (r.matched_count as number) ?? 0,
      status: r.status as GroupAttendanceRecord["status"],
      confirmedBy: (r.confirmed_by as string) ?? undefined,
      confirmedAt: ms(r.confirmed_at as string | null),
      note: (r.note as string) ?? undefined,
    })),
    groupAttendanceMembers: (captureMembers.data ?? []).map(
      (r: Record<string, unknown>) => ({
        id: r.id as string,
        orgId: r.org_id as string,
        groupAttendanceId: r.group_attendance_id as string,
        employeeId: r.employee_id as string,
        detectionStatus: r.detection_status as GroupAttendanceMember["detectionStatus"],
        matchStatus: r.match_status as GroupAttendanceMember["matchStatus"],
        attendanceStatus: r.attendance_status as GroupAttendanceMember["attendanceStatus"],
        reviewStatus: r.review_status as GroupAttendanceMember["reviewStatus"],
        distance: (r.distance as number) ?? undefined,
        attendanceId: (r.attendance_id as string) ?? undefined,
      }),
    ),
    projectNotes: (notes.data ?? []).map((r: Record<string, unknown>) => ({
      id: r.id as string,
      orgId: r.org_id as string,
      projectId: r.project_id as string,
      authorId: r.author_id as string,
      title: r.title as string,
      body: (r.body as string) ?? "",
      category: r.category as string,
      priority: r.priority as ProjectNote["priority"],
      visibility: r.visibility as ProjectNote["visibility"],
      visibleTo: (r.visible_to as string[]) ?? undefined,
      status: r.status as ProjectNote["status"],
      dueDate: (r.due_date as string) ?? undefined,
      remindAt: ms(r.remind_at as string | null),
      reminderSent: (r.reminder_sent as boolean) ?? false,
      pinned: (r.pinned as boolean) ?? false,
      coords:
        r.lat != null && r.lng != null
          ? { lat: r.lat as number, lng: r.lng as number }
          : undefined,
      createdAt: ms(r.created_at as string) ?? Date.now(),
      updatedAt: ms(r.updated_at as string) ?? Date.now(),
    })),
    noteAttachments: (attachments.data ?? []).map((r: Record<string, unknown>) => ({
      id: r.id as string,
      orgId: r.org_id as string,
      noteId: r.note_id as string,
      file: r.file as string,
      name: r.name as string,
      type: r.type as ProjectNoteAttachment["type"],
      size: (r.size as number) ?? 0,
      createdBy: r.created_by as string,
      createdAt: ms(r.created_at as string) ?? Date.now(),
    })),
  };
}

/* ------------------------------------------------------------ work tenders */

export async function upsertWorkTender(t: WorkTender) {
  const sb = requireSupabase();
  const { error } = await sb.from("work_tenders").upsert({
    id: t.id,
    org_id: t.orgId,
    project_id: t.projectId,
    code: t.code,
    mestry_name: t.mestryName,
    mestry_phone: t.mestryPhone ?? null,
    mestry_address: t.mestryAddress ?? null,
    mestry_user_id: t.mestryUserId ?? null,
    site_engineer_id: t.siteEngineerId ?? null,
    nature_of_work: t.natureOfWork,
    rate_items: t.rateItems,
    wage_rates: t.wageRates,
    retention_pct: t.retentionPct,
    tds_pct: t.tdsPct,
    day_hours: t.dayHours,
    start_date: t.startDate || null,
    end_date: t.endDate || null,
    status: t.status,
    notes: t.notes ?? null,
    updated_at: new Date(t.updatedAt).toISOString(),
  } as never);
  if (error) throw error;
}

const isoOrNull = (ms?: number) => (ms ? new Date(ms).toISOString() : null);

export async function upsertTenderDayLog(l: TenderDayLog) {
  const sb = requireSupabase();
  const { error } = await sb.from("tender_day_logs").upsert({
    id: l.id,
    org_id: l.orgId,
    tender_id: l.tenderId,
    project_id: l.projectId,
    log_date: l.date,
    labour: l.labour,
    work: l.work,
    remarks: l.remarks ?? null,
    recorded_by: l.recordedBy,
    status: l.status ?? "approved",
    submitted_by: l.submittedBy ?? null,
    submitted_at: isoOrNull(l.submittedAt),
    verified_by: l.verifiedBy ?? null,
    verified_at: isoOrNull(l.verifiedAt),
    approved_by: l.approvedBy ?? null,
    approved_at: isoOrNull(l.approvedAt),
    returned_by: l.returnedBy ?? null,
    returned_at: isoOrNull(l.returnedAt),
    return_note: l.returnNote ?? null,
    updated_at: new Date(l.updatedAt).toISOString(),
  } as never);
  if (error) throw error;
}

export async function deleteTenderDayLog(id: string) {
  const sb = requireSupabase();
  const { error } = await sb.from("tender_day_logs").delete().eq("id", id);
  if (error) throw error;
}

export async function upsertTenderBill(b: TenderBill) {
  const sb = requireSupabase();
  const { error } = await sb.from("tender_bills").upsert({
    id: b.id,
    org_id: b.orgId,
    tender_id: b.tenderId,
    project_id: b.projectId,
    number: b.number,
    period_from: b.from,
    period_to: b.to,
    day_log_ids: b.dayLogIds,
    outturn: b.outturn,
    nmr: b.nmr,
    retention_pct: b.retentionPct,
    retention: b.retention,
    advance: b.advance,
    other_deductions: b.otherDeductions,
    other_note: b.otherNote ?? null,
    tds_pct: b.tdsPct,
    tds: b.tds,
    payable: b.payable,
    status: b.status,
    approved_by: b.approvedBy ?? null,
    approved_at: b.approvedAt ? new Date(b.approvedAt).toISOString() : null,
    paid_at: b.paidAt ? new Date(b.paidAt).toISOString() : null,
    created_by: b.createdBy,
    updated_at: new Date(b.updatedAt).toISOString(),
  } as never);
  if (error) throw error;
}

export async function deleteTenderBill(id: string) {
  const sb = requireSupabase();
  const { error } = await sb.from("tender_bills").delete().eq("id", id);
  if (error) throw error;
}

/** Every tender, day sheet and bill the signed-in manager may read. */
export async function fetchTenderWorld(): Promise<{
  workTenders: WorkTender[];
  tenderDayLogs: TenderDayLog[];
  tenderBills: TenderBill[];
}> {
  const sb = requireSupabase();
  const [tenders, logs, bills] = await Promise.all([
    sb.from("work_tenders").select("*"),
    sb.from("tender_day_logs").select("*"),
    sb.from("tender_bills").select("*"),
  ]);
  for (const r of [tenders, logs, bills]) {
    if (r.error) throw r.error;
  }
  const ms = (v: unknown) => (typeof v === "string" && v ? new Date(v).getTime() : undefined);
  const num = (v: unknown) => (v == null ? 0 : Number(v));
  const opt = (v: unknown) => (v == null || v === "" ? undefined : (v as string));

  return {
    workTenders: (tenders.data ?? []).map((r: Record<string, unknown>) => ({
      id: r.id as string,
      orgId: r.org_id as string,
      projectId: r.project_id as string,
      code: r.code as string,
      mestryName: r.mestry_name as string,
      mestryPhone: opt(r.mestry_phone),
      mestryAddress: opt(r.mestry_address),
      mestryUserId: opt(r.mestry_user_id),
      siteEngineerId: opt(r.site_engineer_id),
      natureOfWork: (r.nature_of_work as string) ?? "",
      rateItems: (r.rate_items as WorkTender["rateItems"]) ?? [],
      wageRates: (r.wage_rates as WorkTender["wageRates"]) ?? [],
      retentionPct: num(r.retention_pct),
      tdsPct: num(r.tds_pct),
      dayHours: num(r.day_hours) || 8,
      startDate: opt(r.start_date),
      endDate: opt(r.end_date),
      status: r.status as WorkTender["status"],
      notes: opt(r.notes),
      createdAt: ms(r.created_at) ?? Date.now(),
      updatedAt: ms(r.updated_at) ?? Date.now(),
    })),
    tenderDayLogs: (logs.data ?? []).map((r: Record<string, unknown>) => ({
      id: r.id as string,
      orgId: r.org_id as string,
      tenderId: r.tender_id as string,
      projectId: r.project_id as string,
      date: r.log_date as string,
      labour: (r.labour as TenderDayLog["labour"]) ?? [],
      work: (r.work as TenderDayLog["work"]) ?? [],
      remarks: opt(r.remarks),
      recordedBy: r.recorded_by as string,
      status: (r.status as TenderDayLog["status"]) ?? "approved",
      submittedBy: opt(r.submitted_by),
      submittedAt: ms(r.submitted_at),
      verifiedBy: opt(r.verified_by),
      verifiedAt: ms(r.verified_at),
      approvedBy: opt(r.approved_by),
      approvedAt: ms(r.approved_at),
      returnedBy: opt(r.returned_by),
      returnedAt: ms(r.returned_at),
      returnNote: opt(r.return_note),
      createdAt: ms(r.created_at) ?? Date.now(),
      updatedAt: ms(r.updated_at) ?? Date.now(),
    })),
    tenderBills: (bills.data ?? []).map((r: Record<string, unknown>) => ({
      id: r.id as string,
      orgId: r.org_id as string,
      tenderId: r.tender_id as string,
      projectId: r.project_id as string,
      number: num(r.number),
      from: r.period_from as string,
      to: r.period_to as string,
      dayLogIds: (r.day_log_ids as string[]) ?? [],
      outturn: num(r.outturn),
      nmr: num(r.nmr),
      retentionPct: num(r.retention_pct),
      retention: num(r.retention),
      advance: num(r.advance),
      otherDeductions: num(r.other_deductions),
      otherNote: opt(r.other_note),
      tdsPct: num(r.tds_pct),
      tds: num(r.tds),
      payable: num(r.payable),
      status: r.status as TenderBill["status"],
      approvedBy: opt(r.approved_by),
      approvedAt: ms(r.approved_at),
      paidAt: ms(r.paid_at),
      createdBy: r.created_by as string,
      createdAt: ms(r.created_at) ?? Date.now(),
      updatedAt: ms(r.updated_at) ?? Date.now(),
    })),
  };
}
