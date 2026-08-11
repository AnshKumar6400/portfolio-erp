// ---------------------------------------------------------------------------
// @rapidcircuitry/ui — main barrel
// Import from this file only. Sub-path imports are not part of the public API.
// ---------------------------------------------------------------------------

// Theme
export { ThemeProvider, useTheme } from './theme/ThemeProvider';
export { brand, typography, radius } from './theme/tokens';

// Utilities
export { cn } from './cn';
export {
  formatPaiseToINR,
  formatRupeesToINR,
  parseRupeesToPaise,
  paiseToRupees,
  rupeesToPaise,
  amountInWords,
} from './utils/formatINR';
export {
  formatDateInvoice,
  formatDateShort,
  formatDateTime,
  todayIST,
  parseDateInvoice,
  dueDateLabel,
} from './utils/formatDate';
export {
  formatGSTIN,
  isValidGSTIN,
  gstinToStateCode,
  gstinToPAN,
  isInterState,
  isGSTINChecksumValid,
} from './utils/formatGSTIN';

// Icons re-exports
export * from './icons';

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------
export { Button, buttonVariants } from './primitives/button';
export type { ButtonProps } from './primitives/button';

export { Input } from './primitives/input';

export { Label } from './primitives/label';

export {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from './primitives/card';

export { Separator } from './primitives/separator';

export { Badge, badgeVariants } from './primitives/badge';

export { Skeleton } from './primitives/skeleton';

export { Alert, AlertTitle, AlertDescription } from './primitives/alert';

export { Textarea } from './primitives/textarea';

export { Switch } from './primitives/switch';

export { Checkbox } from './primitives/checkbox';

export { Tabs, TabsList, TabsTrigger, TabsContent } from './primitives/tabs';

export {
  Dialog,
  DialogTrigger,
  DialogPortal,
  DialogClose,
  DialogOverlay,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
} from './primitives/dialog';

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
} from './primitives/sheet';

export {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuGroup,
  DropdownMenuPortal,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuRadioGroup,
} from './primitives/dropdown-menu';

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableRow,
  TableHead,
  TableCell,
  TableCaption,
} from './primitives/table';

export {
  Select,
  SelectGroup,
  SelectValue,
  SelectTrigger,
  SelectContent,
  SelectLabel,
  SelectItem,
  SelectSeparator,
  SelectScrollUpButton,
  SelectScrollDownButton,
} from './primitives/select';

export { RadioGroup, RadioGroupItem } from './primitives/radio-group';

export { Popover, PopoverTrigger, PopoverContent } from './primitives/popover';

export {
  Command,
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandShortcut,
  CommandSeparator,
} from './primitives/command';

export { Calendar } from './primitives/calendar';

export {
  Toast,
  ToastAction,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from './primitives/toast';

export {
  NavigationMenu,
  NavigationMenuList,
  NavigationMenuItem,
  NavigationMenuContent,
  NavigationMenuTrigger,
  NavigationMenuLink,
  NavigationMenuIndicator,
  NavigationMenuViewport,
  navigationMenuTriggerStyle,
} from './primitives/navigation-menu';

export {
  Form,
  FormItem,
  FormLabel,
  FormControl,
  FormDescription,
  FormMessage,
  FormField,
} from './primitives/form';

export {
  SidebarProvider,
  Sidebar,
  SidebarTrigger,
  SidebarHeader,
  SidebarFooter,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  useSidebar,
} from './primitives/sidebar';

// ---------------------------------------------------------------------------
// Business components
// ---------------------------------------------------------------------------
export { AmountDisplay } from './business/AmountDisplay';

export { AmountInput } from './business/AmountInput';

export { GSTINInput } from './business/GSTINInput';

export { DateInput } from './business/DateInput';

export { DocStatusBadge } from './business/DocStatusBadge';
export type { DocStatus } from './business/DocStatusBadge';

export { MoneyTotalsBlock } from './business/MoneyTotalsBlock';

export { ApprovalCTA } from './business/ApprovalCTA';

export { StateSelect, INDIAN_STATES } from './business/StateSelect';
export type { StateCode } from './business/StateSelect';

export { Logo } from './business/Logo';

export { CompanyHeader } from './business/CompanyHeader';

export { HSNPicker } from './business/HSNPicker';
export type { HSNEntry } from './business/HSNPicker';

// ---------------------------------------------------------------------------
// Layout components
// ---------------------------------------------------------------------------
export { AppSidebar } from './layout/Sidebar';
export type { AppRole, NavItem, AppSidebarProps } from './layout/Sidebar';

export { TopBar } from './layout/TopBar';
export type { TopBarProps, Notification, UserMenuUser } from './layout/TopBar';

export { RoleGate, useRoleAccess } from './layout/RoleGate';
export type { RoleGateProps } from './layout/RoleGate';

export { EmptyState } from './layout/EmptyState';
export type { EmptyStateProps, EmptyStateAction } from './layout/EmptyState';

export { LoadingSpinner, SkeletonRows } from './layout/LoadingSpinner';
export type { LoadingSpinnerProps, SkeletonRowsProps } from './layout/LoadingSpinner';
