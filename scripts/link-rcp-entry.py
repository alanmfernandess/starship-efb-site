#!/usr/bin/env python3
"""Link the validated RCP edition back to the normal EFB without sharing flight state."""
from pathlib import Path
import sys
root=Path(sys.argv[1])
app=root/'app.js'
html=root/'index.html'
css=root/'app.css'
s=app.read_text()
old="bindTerminalSelects(createTerminalOptions($('terminal-options')));\nstartTerminal(document);"
assert s.count(old)==1
s=s.replace(old,"bindTerminalSelects(createTerminalOptions($('terminal-options')));\nif(location.hash==='#cruise')phaseControls.find(button=>button.dataset.phase==='cruise')?.click();\nstartTerminal(document);")
app.write_text(s)
h=html.read_text()
old='<span id="cruise-active-mode">MNOP</span>\n                </header>'
assert h.count(old)==1
h=h.replace(old,old+'\n                <p class="footnote"><a id="rcp-return" href="../data-card/" rel="noopener">NORMAL EFB · MNOP</a> · SEPARATE TEST SESSION</p>')
html.write_text(h)
css.write_text(css.read_text()+'\n#rcp-return { color:var(--text); text-decoration:underline; }\\n'.replace('\\n','\n'))
