import {
  Armchair,
  ArrowLeftRight,
  Beer,
  Bike,
  Car,
  Clapperboard,
  Fuel,
  Gift,
  HeartPulse,
  Hotel,
  House,
  type LucideIcon,
  Mountain,
  PartyPopper,
  Pizza,
  Plane,
  Receipt,
  ShoppingBag,
  ShoppingBasket,
  SprayCan,
  TreePalm,
  Trophy,
  UserRound,
  Users,
  Utensils,
  Wifi,
  Zap,
} from 'lucide-react';
import type { CSSProperties } from 'react';
import { categoryKind, groupHue, personHue } from '@/lib/look';
import type { Member } from '@/lib/types';
import { Photo } from './Photo';

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  groceries: ShoppingBasket,
  'eating-out': Utensils,
  drinks: Beer,
  rent: House,
  utilities: Zap,
  internet: Wifi,
  household: SprayCan,
  help: UserRound,
  furniture: Armchair,
  taxi: Car,
  fuel: Fuel,
  travel: Plane,
  vehicle: Bike,
  stay: Hotel,
  fun: Clapperboard,
  sports: Trophy,
  shopping: ShoppingBag,
  health: HeartPulse,
  gifts: Gift,
};

const GROUP_ICONS: Record<string, LucideIcon> = {
  '🏖️': TreePalm,
  '🏔️': Mountain,
  '✈️': Plane,
  '🏠': House,
  '🍕': Pizza,
  '🎉': PartyPopper,
  '🏏': Trophy,
  '👥': Users,
};

const SIZES = {
  small: 'size-7 rounded-lg [&_svg]:size-4',
  medium: 'size-10 rounded-xl [&_svg]:size-5',
  large: 'size-14 rounded-2xl [&_svg]:size-7',
};

type Size = keyof typeof SIZES;

export const hueStyle = (hue: number) => ({ '--hue': hue }) as CSSProperties;

export function CategoryTile({ category, size = 'medium' }: { category: string; size?: Size }) {
  const Icon = CATEGORY_ICONS[category] ?? Receipt;
  return (
    <span
      aria-hidden
      style={{ '--kind': `var(--${categoryKind(category)})` } as CSSProperties}
      className={`kind flex shrink-0 items-center justify-center ${SIZES[size]}`}
    >
      <Icon />
    </span>
  );
}

export function GroupTile({ icon, size = 'medium' }: { icon: string; size?: Size }) {
  const Icon = GROUP_ICONS[icon] ?? Users;
  return (
    <span
      aria-hidden
      style={hueStyle(groupHue(icon))}
      className={`solid flex shrink-0 items-center justify-center ${SIZES[size]}`}
    >
      <Icon />
    </span>
  );
}

export function PaymentTile() {
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center bg-sunken text-quiet ${SIZES.medium}`}
    >
      <ArrowLeftRight />
    </span>
  );
}

type AvatarProps = { member: Pick<Member, 'name' | 'imageUrl'>; className?: string };

export function Avatar({ member, className = 'size-9 text-sm' }: AvatarProps) {
  const initial = (
    <span
      aria-hidden
      style={hueStyle(personHue(member.name))}
      className={`face flex shrink-0 items-center justify-center rounded-full font-semibold ${className}`}
    >
      {[...member.name][0]?.toUpperCase()}
    </span>
  );
  if (!member.imageUrl) return initial;
  return (
    <Photo
      src={member.imageUrl}
      fallback={initial}
      className={`shrink-0 rounded-full object-cover outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10 ${className}`}
    />
  );
}

const MAX_FACES = 4;

export function AvatarStack({ members }: { members: Member[] }) {
  const extra = members.length - MAX_FACES;
  return (
    <span aria-hidden className="flex">
      {members.slice(0, MAX_FACES).map((member) => (
        <span key={member.id} className="-ml-2 rounded-full border-2 border-(--around,var(--bg)) first:ml-0">
          <Avatar member={member} className="size-7 text-xs" />
        </span>
      ))}
      {extra > 0 && (
        <span className="-ml-2 flex size-8 items-center justify-center rounded-full border-2 border-(--around,var(--bg)) bg-sunken text-ink text-xs font-medium">
          +{extra}
        </span>
      )}
    </span>
  );
}
