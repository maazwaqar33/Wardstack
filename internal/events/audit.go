package events

// AuditOperation keeps the feed and archive on the same disclosure list.
// Unknown operations must not expose arbitrary journal text.
func AuditOperation(operation string) string {
	switch operation {
	case "authentication.started", "access.denied", "enrollment.accepted", "enrollment.denied",
		"login", "logout", "recover", "setup", "installation", "replace", "revoke", "rotate", "enroll",
		"export.audit", "export.events", "retention.hold.on", "retention.hold.off", "retention.delete",
		"review.schedule", "review.pause", "review.confirm", "review.flag", "review.recheck",
		"inventory.reviewed", "inventory.follow_up",
		"accounts.daily", "accounts.weekly", "accounts.monthly30", "accounts.pause",
		"accounts.capture", "accounts.reviewed", "accounts.follow_up",
		"operator.invite.viewer", "operator.invite.reviewer", "operator.revoke",
		"operator.cases.allow", "operator.cases.remove", "incident.assign", "incident.unassign",
		"incident.add_duplicate", "incident.mark_duplicate", "incident.remove_duplicate", "incident.unmark_duplicate",
		"operator.activate", "operator.login", "operator.logout",
		"incident.investigate", "incident.block", "incident.resume", "incident.resolve", "incident.dismiss", "incident.reopen":
		return operation
	default:
		return "other"
	}
}
