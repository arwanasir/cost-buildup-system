UPDATE public.users
SET role = 'auditor'
WHERE email = 'auditor@company.com'
  AND role = 'general_manager'
  AND EXISTS (SELECT 1 FROM public.roles WHERE code = 'auditor');
