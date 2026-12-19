import { storeOrderStatusBadgeTone, storeOrderStatusLabel } from "@/domains/order/store-order-status";
import { StatusBadge } from "@/components/ui/status-badge";

export function OrderStatusBadge({ status }: { status: string }) {
  return <StatusBadge data-order-status={status} data-status={status} tone={storeOrderStatusBadgeTone(status)}>{storeOrderStatusLabel(status)}</StatusBadge>;
}
