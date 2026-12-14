const Report = require('../models/Report');
const { today } = require('../utils/dates');

class ReportController {
  /** UC-13 Generate reports */
  static index(req, res) {
    const type = req.query.type || 'customers';
    const from = req.query.from || today().slice(0, 4) + '-01-01';
    const to = req.query.to || today();
    const report = Report.generate(type, from, to);
    res.render('reports/index', { title: 'Reports', report, type, from, to, types: Report.TYPES });
  }
  /** <<extend>> Export report (CSV, opens in Excel) */
  static exportCsv(req, res) {
    const report = Report.generate(req.query.type, req.query.from, req.query.to);
    if (report.error) { req.session.flash = { type: 'danger', text: report.error }; return res.redirect('/reports'); }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${report.type}_${report.from}_${report.to}.csv"`);
    res.send(Report.toCSV(report));
  }
}
module.exports = ReportController;
