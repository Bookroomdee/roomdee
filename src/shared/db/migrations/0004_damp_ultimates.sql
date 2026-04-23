CREATE INDEX "idx_bookings_property_id" ON "bookings" USING btree ("property_id");--> statement-breakpoint
CREATE INDEX "idx_bookings_status" ON "bookings" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_bookings_guest_id" ON "bookings" USING btree ("guest_id");--> statement-breakpoint
CREATE INDEX "idx_properties_host_id" ON "properties" USING btree ("host_id");--> statement-breakpoint
CREATE INDEX "idx_properties_status" ON "properties" USING btree ("status");