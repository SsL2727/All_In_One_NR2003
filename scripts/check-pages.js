// parse every inline <script> of every .html page in the given folders (a bad quote once blanked a page)
const fs = require('fs'), path = require('path'), vm = require('vm');
for (const dir of process.argv.slice(2)) {
  let n = 0, bad = 0;
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.html'))) {
    const t = fs.readFileSync(path.join(dir, f), 'utf8');
    const re = /<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/gi; let m;
    while ((m = re.exec(t))) {
      if (/type=["']?(module|text\/template|application\/json)/i.test(m[1])) continue;
      n++;
      try { new vm.Script(m[2], { filename: f }); } catch (e) { bad++; console.log('BAD', f, e.message); }
    }
  }
  console.log(dir, n, 'scripts', bad, 'bad');
}
