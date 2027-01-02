import { Router, type Request, type Response } from "express";
import { loadInitialCityConfiguration } from "../application/ORD/InitialCityConfiguration.js";
import { AuthenticationService } from "../application/REG/AuthenticationService.js";
import { RegistrationService } from "../application/REG/RegistrationService.js";
import { pool } from "../db.js";
import { Order } from "../domain/ORD/Order.js";
import { FareCalculator } from "../domain/PRC/FareCalculator.js";
import {
  DeliveryFeeRule,
  ServiceFeeRule,
  SmallOrderSurchargeRule,
} from "../domain/PRC/PricingRules.js";
import type { PricingConfig } from "../domain/PRC/PricingRule.js";
import { Role } from "../domain/REG/Role.js";
import { OrderService, OrderServiceError } from "../services/orderService.js";
import { PostgresOrderStore } from "../infrastructure/order/PostgresOrderStore.js";
import { DispatchQueueService } from '../application/DLV/DispatchQueueService.js';

import { parseCoordinates } from '../application/DLV/Coordinates.js';

const router = Router();
const authentication = new AuthenticationService(new RegistrationService());
const store = new PostgresOrderStore(pool);
const dispatchQueueService = new DispatchQueueService(pool);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function createOrderService(request: Request): OrderService {
  const token = request.headers.authorization?.replace(/^Bearer\s+/i, "").trim();
  const account = token ? authentication.getCurrentUser(token) : null;
  return new OrderService({
    authentication: {
      getCurrentUser: async () => {
        if (!account) {
          return null;
        }

        let restaurantId: string | null = null;
        if (account.role === Role.RESTAURANT) {
          const result = await pool.query<{ restaurantID: string | number }>(
            `SELECT "restaurantID" FROM public."RestaurantStaff" WHERE "accountID" = $1 LIMIT 1`,
            [account.accountID],
          );
          const assignment = result.rows[0];
          restaurantId = assignment ? String(assignment.restaurantID) : null;
        }

        return {
          id: String(account.accountID),
          role: account.role,
          restaurantId,
        };
      },
    },
    catalog: store,
    orders: store,
  });
}

async function createFareCalculator(): Promise<FareCalculator> {
  const { pricing } = await loadInitialCityConfiguration();
  const config: PricingConfig = pricing;
  return new FareCalculator([
    new DeliveryFeeRule(config),
    new ServiceFeeRule(config),
    new SmallOrderSurchargeRule(config),
  ]);
}

function serializeOrder(order: Order, calculator: FareCalculator) {
  const fare = calculator.calculate(order.lines);
  return {
    orderId: Number(order.id),
    orderStatus: order.status.toLowerCase(),
    cancellation: order.cancellation,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    customerId: Number(order.customerId),
    restaurantId: Number(order.restaurantId),
    subtotal: fare.subtotal,
    breakdown: fare.breakdown,
    total: fare.total,
    items: order.lines.map((line) => ({
      itemId: Number(line.itemId),
      itemName: line.itemName,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
    })),
  };
}

async function serializeOrders(orders: Order[]) {
  const calculator = await createFareCalculator();
  return orders.map((order) => serializeOrder(order, calculator));
}

function sendError(response: Response, error: unknown): void {
  if (error instanceof OrderServiceError) {
    const status = {
      UNAUTHENTICATED: 401,
      FORBIDDEN: 403,
      VALIDATION: 400,
      NOT_FOUND: 404,
      CONFLICT: 409,
    }[error.code];
    response.status(status).json({ error: error.message });
    return;
  }

  console.error("Order request failed:", error);
  response.status(500).json({ error: "An unexpected order error occurred." });
}

router.post("/", async (request, response) => {
  const body: unknown = request.body;
  if (!isRecord(body)
    || !isPositiveInteger(body.restaurantId)
    || !Array.isArray(body.orderLines)
    || body.orderLines.length === 0
    || !body.orderLines.every((line) => isRecord(line)
      && isPositiveInteger(line.itemId)
      && isPositiveInteger(line.quantity))) {
    response.status(400).json({ error: "Choose a restaurant and provide items with positive integer quantities." });
    return;
  }

  try {
    const order = await createOrderService(request).placeOrder({
      restaurantId: String(body.restaurantId),
      lines: body.orderLines.map((line) => ({
        itemId: String((line as Record<string, number>).itemId),
        quantity: (line as Record<string, number>).quantity,
      })),
    });
    response.status(201).json(serializeOrder(order, await createFareCalculator()));
  } catch (error) {
    sendError(response, error);
  }
});

router.get("/", async (request, response) => {
  try {
    const orders = await createOrderService(request).getCustomerOrders();
    response.json(await serializeOrders(orders));
  } catch (error) {
    sendError(response, error);
  }
});

router.get("/restaurant", async (request, response) => {
  try {
    const orders = await createOrderService(request).getRestaurantOrders();
    response.json(await serializeOrders(orders));
  } catch (error) {
    sendError(response, error);
  }
});

router.post("/restaurant/:orderId/accept", async (request, response) => {
  try {
    const order = await createOrderService(request).acceptOrder(String(request.params.orderId));
    response.json(serializeOrder(order, await createFareCalculator()));
  } catch (error) {
    sendError(response, error);
  }
});

router.post("/restaurant/:orderId/preparing", async (request, response) => {
  try {
    const order = await createOrderService(request).startPreparingOrder(String(request.params.orderId));
    response.json(serializeOrder(order, await createFareCalculator()));
  } catch (error) {
    sendError(response, error);
  }
});

router.post(
  '/restaurant/:orderId/ready',
  async (request, response) => {
    try {
      const order = await createOrderService(request)
        .markOrderReady(String(request.params.orderId));

      // The order is READY. Attempt dispatch immediately.
      // If no courier is available, it stays in the queue.
      try {
        await dispatchQueueService.retryPendingOrders();
      } catch (error) {
        console.error(
          'Dispatch retry failed after order became ready:',
          error
        );
      }

      response.json(serializeOrder(order, await createFareCalculator()));
    } catch (error) {
      sendError(response, error);
    }
  }
);

router.post("/restaurant/:orderId/cancel", async (request, response) => {
  try {
    const order = await createOrderService(request).cancelRestaurantOrder(String(request.params.orderId), request.body?.reason);
    response.json(serializeOrder(order, await createFareCalculator()));
  } catch (error) {
    sendError(response, error);
  }
});

router.get("/:orderId/tracking", async (request, response) => {
  response.set("Cache-Control", "no-store");
  const token = request.headers.authorization?.replace(/^Bearer\s+/i, "").trim();
  const account = token ? authentication.getCurrentUser(token) : null;
  if (!account) return response.status(401).json({ error: "Sign in to track an order." });
  if (account.role !== Role.CUSTOMER && account.role !== Role.COURIER) {
    return response.status(403).json({ error: "Tracking is unavailable for this account." });
  }
  const id = Number(request.params.orderId);
  if (!isPositiveInteger(id)) return response.status(400).json({ error: "Invalid order." });

  try {
    const { rows: [row] } = await pool.query(
      `SELECT CASE o."orderStatus" WHEN 'received' THEN 'placed' WHEN 'rejected' THEN 'cancelled'
                ELSE o."orderStatus" END AS "orderStatus", r."restaurantName", r."restaurantPosition",
              o.cancelled_by, o.cancellation_reason, c."courierPosition", d.latitude, d.longitude,
              EXTRACT(EPOCH FROM (now() - CASE WHEN o."orderStatus" = 'picked_up'
                THEN COALESCE(rd.pickup_time, o.updated_at) ELSE a.assigned_at END)) * 1000 AS elapsed
       FROM public.orders o
       JOIN public."Restaurant" r ON r."restaurantID" = o."restaurantID"
       LEFT JOIN public.courier_assignments a ON a.order_id = o.order_id
         AND a.unassigned_at IS NULL AND o."orderStatus" IN ('accepted','preparing','ready','picked_up')
       LEFT JOIN public."Courier" c ON c."accountID" = a.courier_id
       LEFT JOIN public.ready_order_details rd ON rd.order_id = o.order_id
       LEFT JOIN public."Customer" d ON d."accountID" = o."customerID" AND o."orderStatus" = 'picked_up'
       WHERE o.order_id = $1 AND (($2 = 'customer' AND o."customerID" = $3)
                              OR ($2 = 'courier' AND a.courier_id = $3))`,
      [id, account.role, account.accountID],
    );
    if (!row) return response.status(404).json({ error: "Order tracking unavailable." });
    if (!row.courierPosition) return response.json({
      status: row.orderStatus,
      trip: null,
      cancellation: row.cancelled_by ? { by: row.cancelled_by, reason: row.cancellation_reason } : undefined,
    });
    const delivering = row.orderStatus === 'picked_up';
    const restaurant = parseCoordinates(row.restaurantPosition);
    const destination = Number.isFinite(row.latitude) && Number.isFinite(row.longitude)
      && Math.abs(row.latitude) <= 90 && Math.abs(row.longitude) <= 180
      ? { latitude: row.latitude, longitude: row.longitude } : null;
    return response.json({
      status: row.orderStatus,
      trip: {
        restaurant: { ...restaurant, restaurantName: row.restaurantName },
        origin: delivering ? restaurant : parseCoordinates(row.courierPosition),
        destination: delivering ? destination : restaurant,
        elapsedMs: Math.max(0, Number(row.elapsed)),
      },
    });
  } catch {
    return response.status(500).json({ error: "Could not load delivery tracking." });
  }
});

router.get("/:orderId", async (request, response) => {
  try {
    const order = await createOrderService(request).getOrder(String(request.params.orderId));
    response.json(serializeOrder(order, await createFareCalculator()));
  } catch (error) {
    sendError(response, error);
  }
});

router.post("/:orderId/cancel", async (request, response) => {
  try {
    const order = await createOrderService(request).cancelOrder(String(request.params.orderId), request.body?.reason);
    response.json(serializeOrder(order, await createFareCalculator()));
  } catch (error) {
    sendError(response, error);
  }
});

export default router;