-- Starter catalog from the December backup. Preserve existing restaurant data.
DO $seed$
BEGIN
  INSERT INTO public.queues (name)
  SELECT q.name FROM (VALUES ('preparation'), ('dispatch')) AS q(name)
  WHERE NOT EXISTS (SELECT FROM public.queues WHERE name = q.name)
  ON CONFLICT (name) DO NOTHING;

  IF EXISTS (SELECT FROM public."Restaurant") THEN
    RETURN;
  END IF;

  INSERT INTO public."Restaurant" ("restaurantID", "restaurantName", "restaurantPosition", "restaurantStatus")
  VALUES
    (1, 'Sugar Dash Patisserie', '45.5015,-73.565', 'open'),
    (2, 'Old Port Dessert Atelier', '45.5076,-73.5542', 'paused'),
    (3, 'Mile End Sweet Kitchen', '45.523,-73.598', 'open');

  INSERT INTO public."Menu" ("menuID", "restoID")
  VALUES
    (1, 1),
    (2, 2),
    (3, 3);

  INSERT INTO public."MenuItems" ("itemID", "itemName", "itemPrice", "itemStatus", "menuID", "imageUrl")
  VALUES
    (101, 'Maple Tarte', 6.5, 'available', 1, 'https://imgs.search.brave.com/2gFoG4_kCS_wEitJJHwrhVPv1ZuiBHSV7nPAbCta3H4/rs:fit:860:0:0:0/g:ce/aHR0cHM6Ly9jZWxl/YnJhdGlvbmdlbmVy/YXRpb24uY29tL3dw/LWNvbnRlbnQvdXBs/b2Fkcy8yMDEwLzEy/L01hcGxlLUJ1dHRl/ci1UYXJ0cy0xLmpw/Zw'),
    (102, 'Chocolate Eclair', 5.75, 'sold_out', 1, '/menu/sugar-dash/chocolate_eclairs.webp'),
    (103, 'Vanilla Macaron Box', 12, 'available', 1, '/menu/sugar-dash/vanilla_macarons.avif'),
    (201, 'Strawberry Cheesecake', 8.25, 'available', 2, '/menu/old-port/strawberry_cheesecake.webp'),
    (202, 'Lemon Tart', 6, 'available', 2, '/menu/old-port/lemon_tart.jpg'),
    (203, 'Brownie Sundae', 7.5, 'available', 2, '/menu/old-port/brownie_sundae.jpg'),
    (301, 'Pistachio Croissant', 6.25, 'available', 3, '/menu/mile-end/pistachio_croissant.jpg'),
    (302, 'Chocolate Mousse', 7, 'available', 3, '/menu/mile-end/chocolate_mousse.webp'),
    (303, 'Raspberry Macaron Box', 11.5, 'available', 3, '/menu/mile-end/raspberry_macarons.jpg'),
    (305, 'Caramel Cookies', 5, 'available', 1, NULL);

  PERFORM setval(pg_get_serial_sequence('public."Restaurant"', 'restaurantID'), max("restaurantID")) FROM public."Restaurant";
  PERFORM setval(pg_get_serial_sequence('public."Menu"', 'menuID'), max("menuID")) FROM public."Menu";
  PERFORM setval(pg_get_serial_sequence('public."MenuItems"', 'itemID'), max("itemID")) FROM public."MenuItems";
END;
$seed$;
