import {validate,validateOrdinal,contrast} from './v.mjs';
const show=(n,r)=>{print('== '+n+' ok='+r.ok);r.report.forEach(x=>print('  '+JSON.stringify(x).slice(0,230)));};
show('series', validate(['#257de0','#f47230','#00b894'],{mode:'light',surface:'#ffffff',pairs:'all'}));
const bands=['#A8480C','#F2B277','#9DC8F7','#1B64BE'];
show('bands all', validate(bands,{mode:'light',surface:'#ffffff',pairs:'all'}));
show('seq vol', validateOrdinal(['#84b9f3','#519ced','#2370cd','#0f4a96'],{mode:'light',surface:'#ffffff'}));
for (const [f,b] of [['#ffffff','#A8480C'],['#1D2B4F','#F2B277'],['#1D2B4F','#9DC8F7'],['#ffffff','#1B64BE'],['#1D2B4F','#ffffff'],['#4A5B85','#ffffff'],['#4A5B85','#EDF5FD'],['#C4D6EA','#ffffff'],['#1F7A48','#ffffff'],['#C22A3A','#ffffff'],['#5C677D','#ffffff'],['#6B7FA3','#ffffff'],['#8A5A00','#FFF4D6'],['#1757AC','#ffffff'],['#1757AC','#EDF5FD'],['#8294B4','#ffffff']]) print(f+' on '+b+' = '+contrast(f,b).toFixed(2));
