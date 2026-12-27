import nodemailer from 'nodemailer';

export function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export async function dispatchEmail(promise, isTest) {
  if (isTest) {
    await promise;
    return;
  }
  Promise.resolve(promise).catch((err) => {
    console.error('Background email error:', err);
  });
}

export function createEmailService(env) {
  const transporter = env.SMTP_HOST
    ? nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        connectionTimeout: 5000,
        greetingTimeout: 5000,
        socketTimeout: 10000,
        auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
      })
    : nodemailer.createTransport({ jsonTransport: true });

  const from = env.EMAIL_FROM || 'FindIt Campus <noreply@findit.local>';
  const fallbackOrigin = Array.isArray(env.CLIENT_ORIGIN)
    ? env.CLIENT_ORIGIN[0]
    : env.CLIENT_ORIGIN;
  const clientUrl = (env.CLIENT_URL || fallbackOrigin || 'http://localhost:5173').replace(
    /\/+$/,
    ''
  );

  async function safeSendMail(mailOptions) {
    try {
      return await transporter.sendMail({ from, ...mailOptions });
    } catch (err) {
      if (env.NODE_ENV !== 'test') {
        console.error('Failed to send email:', err);
      }
      return null;
    }
  }

  async function sendMatchNotification({
    toEmail,
    recipientName,
    ownItem,
    matchedItem,
    similarityScore,
  }) {
    const scorePct = Math.round(similarityScore * 100);
    const link = `${clientUrl}/items/${matchedItem.id}`;

    const subject = `Possible match found for "${ownItem.title}" on FindIt`;
    const text = [
      `Hi ${recipientName},`,
      '',
      `We found a ${scorePct}% possible match for your item "${ownItem.title}".`,
      `Matched item: ${matchedItem.title}`,
      `Location: ${matchedItem.location}`,
      `View details: ${link}`,
    ].join('\n');

    const html = `
      <p>Hi ${escapeHtml(recipientName)},</p>
      <p>We found a <strong>${scorePct}%</strong> possible match for your item <strong>${escapeHtml(ownItem.title)}</strong>.</p>
      <ul>
        <li><strong>Matched item:</strong> ${escapeHtml(matchedItem.title)}</li>
        <li><strong>Location:</strong> ${escapeHtml(matchedItem.location)}</li>
      </ul>
      <p><a href="${escapeHtml(link)}">View match details on FindIt</a></p>
    `.trim();

    return safeSendMail({ to: toEmail, subject, text, html });
  }

  async function sendNewClaimNotification({
    toEmail,
    finderName,
    itemTitle,
    claimantName,
    answer,
    itemId,
  }) {
    const link = `${clientUrl}/items/${itemId}`;
    const subject = `New claim submitted for "${itemTitle}"`;
    const text = [
      `Hi ${finderName},`,
      '',
      `${claimantName} submitted a claim for "${itemTitle}".`,
      `Verification answer: ${answer}`,
      `Review it on FindIt: ${link}`,
    ].join('\n');

    const html = `
      <p>Hi ${escapeHtml(finderName)},</p>
      <p><strong>${escapeHtml(claimantName)}</strong> submitted a claim for <strong>${escapeHtml(itemTitle)}</strong>.</p>
      <p><strong>Verification answer:</strong> ${escapeHtml(answer)}</p>
      <p><a href="${escapeHtml(link)}">Review claim on FindIt</a></p>
    `.trim();

    return safeSendMail({ to: toEmail, subject, text, html });
  }

  async function sendClaimApprovedNotification({ finder, claimant, item }) {
    const claimantMail = safeSendMail({
      to: claimant.email,
      subject: `Your claim for "${item.title}" was approved!`,
      text: [
        `Hi ${claimant.name},`,
        '',
        `Your claim for "${item.title}" has been approved.`,
        `You can now contact the finder to arrange pickup:`,
        `Name: ${finder.name}`,
        `Email: ${finder.email}`,
      ].join('\n'),
      html: `
        <p>Hi ${escapeHtml(claimant.name)},</p>
        <p>Your claim for <strong>${escapeHtml(item.title)}</strong> has been approved.</p>
        <p>You can now contact the finder to arrange pickup:</p>
        <ul>
          <li><strong>Name:</strong> ${escapeHtml(finder.name)}</li>
          <li><strong>Email:</strong> ${escapeHtml(finder.email)}</li>
        </ul>
      `.trim(),
    });

    const finderMail = safeSendMail({
      to: finder.email,
      subject: `Claim approved for "${item.title}"`,
      text: [
        `Hi ${finder.name},`,
        '',
        `You approved ${claimant.name}'s claim for "${item.title}".`,
        `You can now contact the claimant to arrange handoff:`,
        `Name: ${claimant.name}`,
        `Email: ${claimant.email}`,
      ].join('\n'),
      html: `
        <p>Hi ${escapeHtml(finder.name)},</p>
        <p>You approved <strong>${escapeHtml(claimant.name)}</strong>'s claim for <strong>${escapeHtml(item.title)}</strong>.</p>
        <p>You can now contact the claimant to arrange handoff:</p>
        <ul>
          <li><strong>Name:</strong> ${escapeHtml(claimant.name)}</li>
          <li><strong>Email:</strong> ${escapeHtml(claimant.email)}</li>
        </ul>
      `.trim(),
    });

    return Promise.all([claimantMail, finderMail]);
  }

  async function sendClaimRejectedNotification({ toEmail, claimantName, itemTitle }) {
    const subject = `Update on your claim for "${itemTitle}"`;
    const text = [
      `Hi ${claimantName},`,
      '',
      `Your verification answer for "${itemTitle}" was not approved.`,
      `Thank you for using FindIt.`,
    ].join('\n');

    const html = `
      <p>Hi ${escapeHtml(claimantName)},</p>
      <p>Your verification answer for <strong>${escapeHtml(itemTitle)}</strong> was not approved.</p>
      <p>Thank you for using FindIt.</p>
    `.trim();

    return safeSendMail({ to: toEmail, subject, text, html });
  }

  async function sendClarificationRequestedNotification({
    toEmail,
    claimantName,
    itemTitle,
    question,
    itemId,
  }) {
    const link = `${clientUrl}/items/${itemId}`;
    const subject = `Question about your claim for "${itemTitle}"`;
    const text = [
      `Hi ${claimantName},`,
      '',
      `The finder asked one follow-up question regarding "${itemTitle}":`,
      question,
      `Reply on FindIt: ${link}`,
    ].join('\n');

    const html = `
      <p>Hi ${escapeHtml(claimantName)},</p>
      <p>The finder asked one follow-up question regarding <strong>${escapeHtml(itemTitle)}</strong>:</p>
      <blockquote>${escapeHtml(question)}</blockquote>
      <p><a href="${escapeHtml(link)}">Reply on FindIt</a></p>
    `.trim();

    return safeSendMail({ to: toEmail, subject, text, html });
  }

  async function sendClarificationRepliedNotification({
    toEmail,
    finderName,
    claimantName,
    itemTitle,
    answer,
    itemId,
  }) {
    const link = `${clientUrl}/items/${itemId}`;
    const subject = `Clarification reply received for "${itemTitle}"`;
    const text = [
      `Hi ${finderName},`,
      '',
      `${claimantName} replied to your follow-up question for "${itemTitle}":`,
      answer,
      `Review claim on FindIt: ${link}`,
    ].join('\n');

    const html = `
      <p>Hi ${escapeHtml(finderName)},</p>
      <p><strong>${escapeHtml(claimantName)}</strong> replied to your follow-up question for <strong>${escapeHtml(itemTitle)}</strong>:</p>
      <blockquote>${escapeHtml(answer)}</blockquote>
      <p><a href="${escapeHtml(link)}">Review claim on FindIt</a></p>
    `.trim();

    return safeSendMail({ to: toEmail, subject, text, html });
  }

  return {
    sendMatchNotification,
    sendNewClaimNotification,
    sendClaimApprovedNotification,
    sendClaimRejectedNotification,
    sendClarificationRequestedNotification,
    sendClarificationRepliedNotification,
  };
}
