"""The payouts test's guessing part for the sled alone, with the sled in SPREE (minutes of real guessing, ways included). python3 spree.py CLONE [plain]"""
import sys, os
root=os.path.abspath(sys.argv[1]); sys.path.insert(0, root+"/tools"); plain=len(sys.argv)>2
import test_payouts as tp
if not plain: tp.SPREE=tp.SPREE+("sled",)
sys.argv=["test_payouts.py","--only","bots","--games","sled"]
os.environ["SHOW"]="1"
tp.main()
