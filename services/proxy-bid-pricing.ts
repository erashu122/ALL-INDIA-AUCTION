import { Prisma } from "@prisma/client";

type Money = Prisma.Decimal;
type StandingBid = { vendorOrganizationId: string; amount: Money };
type Limit = StandingBid & { configuredById: string | null };

export function chooseProxyBid(
  type: "FORWARD" | "REVERSE",
  step: Money,
  opening: Money | null,
  standing: StandingBid | null,
  oldestFirst: readonly Limit[],
) {
  const direction = type === "FORWARD" ? 1 : -1;
  const score = (amount: Money) => amount.times(direction);
  const entry = standing ? score(standing.amount).plus(step) : opening && score(opening);
  if (!entry) return null;

  const challengers = oldestFirst
    .filter((limit) => limit.vendorOrganizationId !== standing?.vendorOrganizationId && score(limit.amount).gte(entry))
    .sort((left, right) => score(right.amount).comparedTo(score(left.amount)));
  const first = challengers[0];
  if (!first) return null;

  const defendingLimit = oldestFirst.find((limit) => limit.vendorOrganizationId === standing?.vendorOrganizationId);
  const defends = defendingLimit && score(defendingLimit.amount).gte(score(first.amount));
  const winner = defends ? defendingLimit : first;
  const rivalLimits = defends
    ? [score(first.amount)]
    : [
        standing && score(standing.amount),
        defendingLimit && score(defendingLimit.amount),
        challengers[1] && score(challengers[1].amount),
      ].filter((value): value is Money => Boolean(value));
  const clearingPrice = rivalLimits.length ? Prisma.Decimal.max(entry, Prisma.Decimal.max(...rivalLimits).plus(step)) : entry;
  return { ...winner, amount: Prisma.Decimal.min(score(winner.amount), clearingPrice).times(direction) };
}
