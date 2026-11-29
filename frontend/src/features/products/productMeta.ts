import {
  Filter,
  Wind,
  Rotate3d,
  Layers3,
  FlaskConical,
  Cylinder,
  type LucideIcon,
} from 'lucide-react';
import type { ProductCode } from '@/models';

export const productIcon: Record<ProductCode, LucideIcon> = {
  ANF: Filter,
  ANFD: Wind,
  RCVD: Rotate3d,
  RVPD: Layers3,
  REACTOR: FlaskConical,
  TANKS: Cylinder,
};

export const productAccent: Record<ProductCode, string> = {
  ANF: 'from-navy-600 to-navy-800',
  ANFD: 'from-steel-500 to-steel-700',
  RCVD: 'from-teal-500 to-teal-700',
  RVPD: 'from-steel-600 to-navy-700',
  REACTOR: 'from-navy-700 to-steel-700',
  TANKS: 'from-ink-600 to-navy-800',
};
