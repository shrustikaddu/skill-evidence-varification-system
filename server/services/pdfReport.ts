import PDFDocument from 'pdfkit';
import type {
  SkillVerificationRecord,
  StudentRecord,
  UserRecord,
  VerificationReportRecord,
} from '../types.ts';

export function generateVerificationReportPdf(params: {
  user: UserRecord;
  student: StudentRecord;
  report: VerificationReportRecord;
  skills: SkillVerificationRecord[];
  hideEmail?: boolean;
}): Promise<Buffer> {
  const { user, student, report, skills, hideEmail = false } = params;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: 'LETTER' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header banner
    doc.rect(48, 44, 516, 62).fill('#1E3A8A');
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(17).text('SKILL EVIDENCE VERIFICATION REPORT', 64, 58);
    doc
      .font('Helvetica')
      .fontSize(9.5)
      .fillColor('#DBEAFE')
      .text(
        `Generated ${new Date(report.generatedAt).toUTCString()} | Placement Cell Verification Dossier`,
        64,
        82
      );

    // Student Identity Block
    doc.y = 124;
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(12).text('Candidate Profile', 48);
    doc.moveDown(0.35);
    doc.font('Helvetica').fontSize(10).fillColor('#334155');
    doc.text(
      `Name: ${user.fullName}    |    Roll Number: ${student.rollNumber}    |    Email: ${
        hideEmail ? 'Contact via Placement Cell' : user.email
      }`
    );
    doc.text(
      `Department: ${student.department}    |    Class of ${student.graduationYear}    |    GitHub: ${student.githubUsername || 'Not linked'}`
    );

    // Overall Summary Strip
    doc.moveDown(0.9);
    const boxY = doc.y;
    doc.rect(48, boxY, 516, 54).fillAndStroke('#F8FAFC', '#CBD5E1');
    doc.fillColor('#1D4ED8').font('Helvetica-Bold').fontSize(16).text(`${report.overallScore.toFixed(1)}%`, 64, boxY + 11);
    doc.fillColor('#475569').font('Helvetica').fontSize(8.5).text('OVERALL SCORE', 64, boxY + 32);

    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(11).text(report.overallStatus.replace(/_/g, ' '), 175, boxY + 13);
    doc.fillColor('#475569').font('Helvetica').fontSize(8.5).text('VERIFICATION STATUS', 175, boxY + 32);

    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(10).text(
      `Verified: ${report.verifiedCount}   |   Partial: ${report.partiallyVerifiedCount}   |   Unverified: ${report.unverifiedCount}   |   Insufficient: ${report.insufficientEvidenceCount}`,
      325,
      boxY + 20
    );

    // Skill-Wise Verification Table
    doc.y = boxY + 72;
    doc.fillColor('#1D4ED8').font('Helvetica-Bold').fontSize(12).text('Skill-Wise Verification Matrix', 48);
    doc.moveDown(0.4);

    const colX = [48, 168, 250, 294, 342, 386, 434];
    const renderHeader = (yPos: number) => {
      doc.rect(48, yPos, 516, 20).fill('#2563EB');
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8.5);
      doc.text('Skill', colX[0] + 6, yPos + 6);
      doc.text('Category', colX[1], yPos + 6);
      doc.text('Cert', colX[2], yPos + 6);
      doc.text('GitHub', colX[3], yPos + 6);
      doc.text('Code', colX[4], yPos + 6);
      doc.text('Final', colX[5], yPos + 6);
      doc.text('Status', colX[6], yPos + 6);
    };

    let y = doc.y;
    renderHeader(y);
    y += 22;

    if (skills.length === 0) {
      doc.fillColor('#475569').font('Helvetica').fontSize(9.5).text('No skills extracted or evaluated yet.', 54, y + 6);
      y += 28;
    } else {
      skills.forEach((item, idx) => {
        if (y > 690) {
          doc.addPage();
          y = 48;
          renderHeader(y);
          y += 22;
        }
        if (idx % 2 === 1) {
          doc.rect(48, y - 2, 516, 18).fill('#F8FAFC');
        }
        doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(8.5).text(item.skillName.slice(0, 22), colX[0] + 6, y + 2);
        doc.fillColor('#475569').font('Helvetica').fontSize(8.5).text(item.category.slice(0, 16), colX[1], y + 2);
        doc.text(`${item.certificateScore.toFixed(0)}`, colX[2], y + 2);
        doc.text(`${item.githubScore.toFixed(0)}`, colX[3], y + 2);
        doc.text(`${item.codeScore.toFixed(0)}`, colX[4], y + 2);
        doc.fillColor('#0F172A').font('Helvetica-Bold').text(`${item.finalScore.toFixed(1)}%`, colX[5], y + 2);
        doc.font('Helvetica').text(item.status.replace(/_/g, ' '), colX[6], y + 2);
        y += 18;
      });
    }

    // Recommendations
    if (y > 640) {
      doc.addPage();
      y = 48;
    } else {
      y += 16;
    }
    doc.fillColor('#1D4ED8').font('Helvetica-Bold').fontSize(12).text('Recommendations', 48, y);
    y += 18;
    doc.fillColor('#334155').font('Helvetica').fontSize(9.5);
    for (const rec of report.recommendations) {
      doc.text(`• ${rec}`, 52, y, { width: 508 });
      y = doc.y + 5;
    }

    doc.end();
  });
}
