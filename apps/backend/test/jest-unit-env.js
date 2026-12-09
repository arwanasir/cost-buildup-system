// Unit tests exercise the ERP integration; it is optional at runtime.
process.env.ERP_BASE_URL = process.env.ERP_BASE_URL || 'http://erp.test.local';
process.env.ERP_API_KEY = process.env.ERP_API_KEY || 'test_erp_key';
