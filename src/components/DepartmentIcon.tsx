import {
  Briefcase,
  Building2,
  Car,
  FileBadge,
  Globe,
  Hash,
  HeartPulse,
  IdCard,
  Landmark,
  ShieldCheck,
} from 'lucide-react';
import React from 'react';

export const DepartmentIcon: React.FC<{name: string; className?: string}> = ({
  name,
  className = 'h-4 w-4',
}) => {
  switch (name) {
    case 'hash':
      return <Hash className={className} />;
    case 'id-card':
      return <IdCard className={className} />;
    case 'globe':
      return <Globe className={className} />;
    case 'landmark':
      return <Landmark className={className} />;
    case 'car':
      return <Car className={className} />;
    case 'heart-pulse':
      return <HeartPulse className={className} />;
    case 'shield-check':
      return <ShieldCheck className={className} />;
    case 'briefcase':
      return <Briefcase className={className} />;
    case 'file-badge':
      return <FileBadge className={className} />;
    default:
      return <Building2 className={className} />;
  }
};
