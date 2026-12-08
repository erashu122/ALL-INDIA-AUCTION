export function activeClientOrganization(userId: string) {
  return { type: "CLIENT" as const, isActive: true, users: { some: { userId } } };
}
