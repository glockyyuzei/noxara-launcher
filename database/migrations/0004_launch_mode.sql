-- How an instance was started last: with only the Noxara menus, or with the whole client.
ALTER TABLE instances ADD COLUMN launch_mode TEXT NOT NULL DEFAULT 'standard' CHECK (launch_mode IN ('standard', 'client'));
