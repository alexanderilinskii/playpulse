from unittest import TestCase
from find import rank


class TestRank(TestCase):
    def test_uses_views_after_relevance(self):
        records = [
            {"id":str(i).zfill(11),"title":title,"view_count":views,"duration":1000}
            for i,(title,views) in enumerate([
                ("Game ABC 3 gameplay no commentary", 10000),
                ("Game ABC 3 gameplay trailer", 9999),
                ("Game ABC 2 gameplay", 9000),
                ("Game ABC 3 gameplay", 10),
                ("Game ABC 3 playthrough", 50),
            ])
        ]
        self.assertEqual([r['view_count'] for r in rank("Game ABC 3",records)],[50,10])

    def test_short_title_cannot_be_reordered(self):
        wrong={"id":"abcdefghijk","title":"Whiskers of Winter gameplay","view_count":1,"duration":1200}
        self.assertEqual(rank("Winter Whiskers",[wrong]),[])
