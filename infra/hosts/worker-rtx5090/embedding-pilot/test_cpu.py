import unittest
import numpy as np
from qualify_cpu import pooled,assert_fixture,DIM
from embedding_server import input_texts,decode_unique,MODEL
class PipelineTests(unittest.TestCase):
    def test_attention_mask_mean_l2(self):
        h=np.zeros((1,3,DIM),dtype=np.float32);h[0,0,0]=2;h[0,1,1]=2;h[0,2,2]=1000
        result=pooled(h,np.array([[1,1,0]]))
        self.assertAlmostEqual(float(result[0,0]),2**-0.5,places=6)
        self.assertAlmostEqual(float(result[0,1]),2**-0.5,places=6)
        self.assertEqual(float(result[0,2]),0)
    def test_bad_shape_mask_norm_denied(self):
        for h,m in ((np.zeros((1,3,DIM-1)),np.ones((1,3))), (np.zeros((1,3,DIM)),np.zeros((1,3))), (np.zeros((1,3,DIM)),np.ones((1,3))), (np.full((1,3,DIM),np.nan),np.ones((1,3)))):
            with self.assertRaises(ValueError):pooled(h,m)
    def test_fixture_repeatability_and_collapse(self):
        x=np.zeros((3,DIM),dtype=np.float32);x[0,0]=x[1,0]=1;x[2,1]=1
        assert_fixture(x,x.copy())
        with self.assertRaises(ValueError):assert_fixture(x,np.roll(x,1,axis=1))
        with self.assertRaises(ValueError):assert_fixture(np.repeat(x[0:1],3,axis=0),np.repeat(x[0:1],3,axis=0))
    def test_http_policy_no_override_invalid_types_or_duplicates(self):
        self.assertEqual(input_texts({"model":MODEL,"input":"fixture"}),["fixture"])
        for obj in ({"model":MODEL,"input":True},{"model":MODEL,"input":["fixture"]*5},{"model":MODEL,"input":"x"*2049},{"model":MODEL,"input":"fixture","provider":"paid"}):
            with self.assertRaises(ValueError):input_texts(obj)
        with self.assertRaises(LookupError):input_texts({"model":"nyra-embedding","input":"fixture"})
        with self.assertRaises(ValueError):decode_unique(b'{"model":"a","model":"b"}')
if __name__=="__main__":unittest.main()
