-- Procurement roles create POs and must see the NBE reference rate (and the
-- approval thresholds) in the PO wizard; without read access the wizard
-- silently fell back to an exchange rate of 1.
INSERT INTO public.role_permissions (role_code, permission_code)
SELECT permitted.role_code, permitted.permission_code
FROM (
  VALUES
    ('procurement_officer', 'rates:read'),
    ('procurement_officer', 'settings:read'),
    ('procurement_manager', 'rates:read'),
    ('procurement_manager', 'settings:read')
) AS permitted(role_code, permission_code)
WHERE EXISTS (
  SELECT 1 FROM public.roles WHERE roles.code = permitted.role_code
)
AND EXISTS (
  SELECT 1 FROM public.permissions WHERE permissions.code = permitted.permission_code
)
ON CONFLICT DO NOTHING;
