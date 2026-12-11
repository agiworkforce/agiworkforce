-- Reversal of 0473: the device class and operating-system family on product
-- analytics events are removed.
--
-- WHAT THIS COSTS: the stored device class and operating system of every
-- event written since 0473 are lost, so the staff overview's device and
-- operating-system breakdown reads as nothing to measure. The events
-- themselves, their surface and every other column remain. A build that
-- still writes the columns fails its analytics inserts until it is replaced,
-- so roll the web build back first.

begin;

alter table public.product_analytics_events
  drop column if exists client_os,
  drop column if exists client_device_class;

delete from public.schema_migrations where filename = '0473_product_analytics_client_dimensions.sql';

commit;
