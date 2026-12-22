/run/media/superinodez/SSD1/snow-day/RnD/prototypes/15-art-pipeline/src/build_parts.sh | grep FAIL; /home/superinodez/.cache/snowday-tools/blender-5.2.6/blender -b --factory-startup --python /run/media/superinodez/SSD1/snow-day/RnD/prototypes/15-art-pipeline/src/export.py 2>&1 | grep -E "Error"; python3 web.py styles.html styles.png 1600 1160 2
python3 -c "
from PIL import Image
im=Image.open('styles.png').convert('RGB');print(im.size);im.resize((1600,1160),Image.LANCZOS).save('/run/media/superinodez/SSD1/snow-day/RnD/prototypes/15-art-pipeline/style-options.png',optimize=True)"
