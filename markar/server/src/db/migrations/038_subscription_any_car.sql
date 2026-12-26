-- A subscription covers any of the customer's cars of its size, not one car.
UPDATE customer_subscriptions SET vehicle_id = NULL WHERE vehicle_id IS NOT NULL;
