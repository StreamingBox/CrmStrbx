import unittest
from app.profile import ProfileProvider


class CatalogProfileTest(unittest.IsolatedAsyncioTestCase):
    async def test_each_commercial_turn_refreshes_prices_and_failure_removes_stale_prices(self):
        class Crm:
            amount = 15000
            fail = False
            async def get_profile(self):
                if self.fail:
                    raise AttributeError("offline")
                return {"profile": {"role": "asistente_comercial"},
                        "quickReplies": [{"shortcut": "netflix", "body": str(self.amount)}],
                        "platformPrices": [{"key": "netflix", "name": "Netflix", "aliases": ["netflix"], "priceCop": self.amount, "durationDays": 30}]}
        crm = Crm()
        provider = ProfileProvider(crm, default_name="CRM", ttl=300)
        self.assertEqual((await provider.get()).platform_prices[0]["priceCop"], 15000)
        crm.amount = 18000
        self.assertEqual((await provider.get()).platform_prices[0]["priceCop"], 18000)
        crm.fail = True
        stale = await provider.get()
        self.assertEqual(stale.platform_prices, [])
        self.assertEqual(stale.quick_replies, [])


if __name__ == "__main__":
    unittest.main()
