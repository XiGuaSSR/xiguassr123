const fs = require('fs');
const path = 'C:/Users/Administrator/Desktop/jimengAuto/src-tauri/worker/skills/dreamina/AIDomSkill.js';

try {
  const stats = fs.statSync(path);
  console.log('File exists, size:', stats.size);
  
  const content = fs.readFileSync(path, 'utf8');
  const lines = content.split('\n');
  console.log('Total lines:', lines.length);
  
  // Search for duration-related keywords
  const durationPatterns = ['时长', 'duration', '15s', 'setDuration'];
  
  console.log('\n=== Duration-related lines ===');
  lines.forEach((line, i) => {
    for (const p of durationPatterns) {
      if (line.includes(p)) {
        console.log(`Line ${i+1}: ${line.substring(0, 250)}`);
        break;
      }
    }
  });
  
  console.log('\n=== abortFlag lines ===');
  lines.forEach((line, i) => {
    if (line.includes('abortFlag')) {
      console.log(`Line ${i+1}: ${line.substring(0, 250)}`);
    }
  });
  
  // Also show lines around 456
  console.log('\n=== Lines around 456 (±5) ===');
  for (let i = Math.max(0, 455-5); i < Math.min(lines.length, 456+5); i++) {
    console.log(`Line ${i+1}: ${lines[i].substring(0, 250)}`);
  }
} catch(e) {
  console.error('Error:', e.message);
  console.error(e.stack);
}
