python3 run.py t3_default_avg.json
python3 run.py t3_exploit.json
python3 run.py t3_free_boots.json
python3 run.py t2.json
python3 run.py t4.json
for n in free_wander default_farmer default_strong; do python3 run.py t3_$n.json; done
