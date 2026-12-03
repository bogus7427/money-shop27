import { randomUUID } from "node:crypto";

export function createAccountData(displayName: string) {
  const memberId = randomUUID();
  const ledgerId = randomUUID();

  return {
    members: [{ id: memberId, name: displayName, color: "#6374e8", role: "owner" }],
    ledgers: [{
      id: ledgerId,
      name: "내 가계부",
      kind: "personal",
      memberIds: [memberId],
      roles: { [memberId]: "owner" },
      budget: 1200000,
    }],
    expenses: [],
    activeLedgerId: ledgerId,
    activeMemberId: memberId,
    session: true,
  };
}
