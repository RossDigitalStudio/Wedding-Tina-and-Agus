import type { Guest, GuestGroup } from "./types";

export const GUEST_SORT_MODES = ["last_name", "first_name", "group", "group_type"] as const;
export type GuestSortMode = (typeof GUEST_SORT_MODES)[number];
export const GROUP_TYPE_LABELS = {
  family: "Familias",
  friends: "Amigos",
  couple: "Parejas",
  other: "Otros grupos",
  none: "Sin grupo",
} as const;
export type GroupOrderKey = keyof typeof GROUP_TYPE_LABELS;
export const DEFAULT_GROUP_ORDER: GroupOrderKey[] = ["family", "friends", "couple", "other", "none"];
const collator = new Intl.Collator("es", { sensitivity: "base", numeric: true });

export function normalizeGroupOrder(value: unknown): GroupOrderKey[] {
  const keys = Array.isArray(value)
    ? value.filter((key): key is GroupOrderKey => typeof key === "string" && Object.hasOwn(GROUP_TYPE_LABELS, key))
    : [];
  return [...new Set([...keys, ...DEFAULT_GROUP_ORDER])];
}

export function guestGroupType(guest: Guest, groups: ReadonlyMap<string, GuestGroup>): GroupOrderKey {
  const group = groups.get(guest.group_id || "");
  if (!group) return "none";
  return group.group_type === "family" || group.group_type === "friends" || group.group_type === "couple"
    ? group.group_type
    : "other";
}

export function sortGuests(
  guests: readonly Guest[],
  groups: ReadonlyMap<string, GuestGroup>,
  mode: GuestSortMode,
  groupOrder: readonly GroupOrderKey[],
): Guest[] {
  const order = normalizeGroupOrder(groupOrder);
  const byName = (a: Guest, b: Guest) =>
    collator.compare(a.last_name, b.last_name) ||
    collator.compare(a.first_name, b.first_name) ||
    collator.compare(a.id, b.id);
  const byGroup = (a: Guest, b: Guest) => {
    const aGroup = groups.get(a.group_id || ""),
      bGroup = groups.get(b.group_id || "");
    return (
      Number(!aGroup) - Number(!bGroup) || collator.compare(aGroup?.name || "", bGroup?.name || "") || byName(a, b)
    );
  };
  return [...guests].sort((a, b) => {
    if (mode === "group_type")
      return order.indexOf(guestGroupType(a, groups)) - order.indexOf(guestGroupType(b, groups)) || byGroup(a, b);
    if (mode === "group") return byGroup(a, b);
    if (mode === "first_name") return collator.compare(a.first_name, b.first_name) || byName(a, b);
    return byName(a, b);
  });
}
