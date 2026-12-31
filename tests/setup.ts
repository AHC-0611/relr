process.env.MOCK_PROVIDERS = "true";
process.env.DEV_SHOW_MAGIC_LINKS = "true";
process.env.LAUNCH_MARKET = "";
process.env.ALLOW_USER_REPORTED_ASKING_PRICE = "true";
process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
