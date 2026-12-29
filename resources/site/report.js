import '../shared/report.css';
import './report.css';
import { renderReport } from '../shared/report.js';

const d = JSON.parse(document.getElementById('report-data').textContent);
renderReport(document.getElementById('report'), d.report, { pages: d.config });
document.getElementById('print')?.addEventListener('click', () => window.print());
