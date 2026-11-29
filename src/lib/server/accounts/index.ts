/**
 * Accounts, sessions and the team's second factor, for the rest of the app. Pages and endpoints
 * that need someone signed in call `requireUser(event)` or `requireAdmin(event)` in their load or
 * action; `event.locals.user` is filled on every request by `hooks.server.ts`.
 */
export { requireAdmin, requireUser, safeNext, signInAddress, hereOf, type User } from './guard.ts';
export { accountById, findAccount, listAccounts, type Account } from './accounts.ts';
export { endSession, endSessionsOf, sessionsOf, type Session } from './sessions.ts';
export { adminList, isAdminEmail, vonageSettings } from './config.ts';
export {
	createInvite,
	readInvite,
	useInvite,
	revokeInvite,
	listInvites,
	invitesUsedBy,
	inviteLink,
	stateOf as inviteState,
	type Invite,
	type InviteCheck
} from './invites.ts';
