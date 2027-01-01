package events

// Use the same exact operation codes for filtering, event display and
// archive disclosure. Administrative changes carry no inferred risk.
var auditLabels = func() map[string]label {
	out := make(map[string]label)
	add := func(outcome, risk string, codes ...string) {
		for _, code := range codes {
			out[code] = label{code, outcome, risk}
		}
	}
	add("pending", "unknown",
		"authentication.started",
	)
	add("failure", "medium",
		"access.denied",
		"enrollment.denied",
	)
	add("success", "low",
		"enrollment.accepted",
		"login",
		"operator.login",
	)
	add("recorded", "unknown",
		"logout",
		"recover",
		"setup",
		"installation",
		"replace",
		"revoke",
		"rotate",
		"enroll",
		"export.audit",
		"export.events",
		"preserve.events",
		"preserve.audit",
		"audit.checkpoint",
		"audit.matched",
		"audit.changed",
		"retention.hold.on",
		"retention.hold.off",
		"retention.delete",
		"retention.policy",
		"review.schedule",
		"review.pause",
		"review.confirm",
		"review.recheck",
		"privilege.start",
		"privilege.cancel",
		"privilege.confirm",
		"privilege.recheck",
		"inventory.reviewed",
		"accounts.daily",
		"accounts.weekly",
		"accounts.monthly30",
		"accounts.pause",
		"accounts.capture",
		"accounts.reviewed",
		"operator.invite.viewer",
		"operator.invite.reviewer",
		"operator.revoke",
		"operator.cases.allow",
		"operator.cases.remove",
		"incident.assign",
		"incident.unassign",
		"incident.add_duplicate",
		"incident.mark_duplicate",
		"incident.remove_duplicate",
		"incident.unmark_duplicate",
		"operator.activate",
		"operator.logout",
		"incident.investigate",
		"incident.block",
		"incident.resume",
		"incident.resolve",
		"incident.dismiss",
		"incident.reopen",
	)
	add("attention", "medium",
		"review.flag",
		"privilege.flag",
		"inventory.follow_up",
		"accounts.follow_up",
	)
	return out
}()

func AuditOperation(operation string) string {
	if _, ok := auditLabels[operation]; ok {
		return operation
	}
	return "other"
}
