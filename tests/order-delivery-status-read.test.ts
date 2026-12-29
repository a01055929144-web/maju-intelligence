import { describe, expect, it, vi } from "vitest";
import { readOrderDeliveryStatuses } from "../application/delivery/order-delivery-status-read";

describe("order delivery status read", () => {
  it("returns the same completion proof and confirmed vehicle by order", async () => {
    const request = vi.fn(async (path: string) => {
      if (path.startsWith("store_order_delivery_completion_orders_09")) return [{ completed_revision: 3, completion_event_id: "event-1", order_id: "order-1" }];
      if (path.startsWith("store_order_delivery_completions_09")) return [{ completed_at: "2026-12-01T01:00:00Z", completion_event_id: "event-1", customer_id: "customer-1", note_id: "note-1" }];
      if (path.startsWith("store_order_delivery_completion_attachments_09")) return [{ attachment_id: "photo-1", completion_event_id: "event-1", customer_id: "customer-1" }];
      if (path.startsWith("normalized_customers")) return [{ id: "customer-1", delivery_vehicle: "1호차" }];
      if (path.startsWith("route_plan_confirmations")) return [{ customer_ids: ["customer-1"] }];
      return [];
    });

    const result = await readOrderDeliveryStatuses("company-1", [{ customerId: "customer-1", deliveryDate: "2026-12-01", id: "order-1", revision: 3 }], request);
    expect(result.get("order-1")).toMatchObject({ attachmentCount: 1, completedAt: "2026-12-01T01:00:00Z", confirmedVehicle: "1호차" });
  });
});
