/**
 * Re-export lucide-react icons used across the application.
 * Import from here to keep a single import surface and enable
 * tree-shaking through tsup's bundling.
 *
 * Add icons here as features are built — do not import from
 * lucide-react directly in consumer components.
 */
export {
  // Navigation & layout
  LayoutDashboard,
  Menu,
  X,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  ChevronUp,
  ChevronsUpDown,
  SidebarOpen,
  SidebarClose,
  PanelLeft,
  // Actions
  Plus,
  Pencil,
  Trash2,
  Copy,
  Download,
  Upload,
  Share2,
  Send,
  Check,
  RefreshCw,
  Search,
  Filter,
  SlidersHorizontal,
  // Documents
  FileText,
  FilePlus,
  FileCheck,
  FileX,
  Files,
  Receipt,
  ScrollText,
  Stamp,
  Printer,
  QrCode,
  // Finance
  IndianRupee,
  TrendingUp,
  TrendingDown,
  BarChart3,
  PieChart,
  ArrowUpRight,
  ArrowDownRight,
  Wallet,
  CreditCard,
  Landmark,
  BadgeIndianRupee,
  // Status
  CircleCheck,
  CircleX,
  CircleAlert,
  CircleHelp,
  Info,
  AlertTriangle,
  Clock,
  Timer,
  CalendarDays,
  CalendarClock,
  Calendar,
  // GST / compliance
  ShieldCheck,
  ShieldAlert,
  BadgeCheck,
  // People & org
  User,
  Users,
  Building2,
  Briefcase,
  Mail,
  Phone,
  MapPin,
  // Misc
  Settings,
  Bell,
  BellDot,
  LogOut,
  Eye,
  EyeOff,
  ExternalLink,
  Link,
  Loader2,
  Ellipsis,
  GripVertical,
  Package,
  Boxes,
  Layers,
} from 'lucide-react';

export type { LucideIcon, LucideProps } from 'lucide-react';
