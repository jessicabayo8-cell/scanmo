/**
 * Formats academic citations in APA 7th, MLA 9th, Chicago, and IEEE styles.
 * Supports sourceType: 'website' | 'book' | 'journal'
 */

function parseAuthor(authorRaw) {
  const clean = (authorRaw || '').trim();
  if (!clean) return { first: '', last: '', full: 'Unknown Author', apa: '', mla: '', ieee: '' };

  const parts = clean.split(/\s+/);
  if (parts.length === 1) {
    return {
      first: '',
      last: parts[0],
      full: parts[0],
      apa: parts[0],
      mla: parts[0],
      ieee: parts[0]
    };
  }
  const last = parts[parts.length - 1];
  const firstParts = parts.slice(0, -1);
  const initials = firstParts.map((p) => `${p[0].toUpperCase()}.`).join(' ');
  const firstFull = firstParts.join(' ');

  return {
    first: firstFull,
    last,
    full: clean,
    apa: `${last}, ${initials}`,
    mla: `${last}, ${firstFull}`,
    ieee: `${initials} ${last}`
  };
}

export function generateCitation(data) {
  const {
    style = 'APA',
    sourceType = 'website',
    author = '',
    title = 'Untitled Source',
    publisher = '',
    year = 'n.d.',
    url = '',
    volume = '',
    issue = '',
    pages = ''
  } = data;

  const auth = parseAuthor(author);
  const cleanTitle = title.trim() || 'Untitled Source';
  const cleanYear = (year || '').trim() || 'n.d.';
  const cleanPub = publisher.trim();
  const cleanUrl = url.trim();

  if (style === 'APA') {
    const who = auth.apa || cleanPub || 'Unknown';
    if (sourceType === 'book') {
      return {
        html: `${who} (${cleanYear}). <em>${cleanTitle}</em>.${cleanPub ? ` ${cleanPub}.` : ''}`,
        plain: `${who} (${cleanYear}). ${cleanTitle}.${cleanPub ? ` ${cleanPub}.` : ''}`
      };
    }
    if (sourceType === 'journal') {
      const volStr = volume ? `, <em>${volume}</em>${issue ? `(${issue})` : ''}` : '';
      const pageStr = pages ? `, ${pages}` : '';
      return {
        html: `${who} (${cleanYear}). ${cleanTitle}. <em>${cleanPub || 'Journal'}</em>${volStr}${pageStr}.${cleanUrl ? ` ${cleanUrl}` : ''}`,
        plain: `${who} (${cleanYear}). ${cleanTitle}. ${cleanPub || 'Journal'}${volume ? `, ${volume}${issue ? `(${issue})` : ''}` : ''}${pageStr}.${cleanUrl ? ` ${cleanUrl}` : ''}`
      };
    }
    // website
    return {
      html: `${who} (${cleanYear}). <em>${cleanTitle}</em>.${cleanPub ? ` ${cleanPub}.` : ''}${cleanUrl ? ` ${cleanUrl}` : ''}`,
      plain: `${who} (${cleanYear}). ${cleanTitle}.${cleanPub ? ` ${cleanPub}.` : ''}${cleanUrl ? ` ${cleanUrl}` : ''}`
    };
  }

  if (style === 'MLA') {
    const who = auth.mla ? `${auth.mla}. ` : '';
    if (sourceType === 'book') {
      return {
        html: `${who}<em>${cleanTitle}</em>. ${cleanPub ? `${cleanPub}, ` : ''}${cleanYear}.`,
        plain: `${who}${cleanTitle}. ${cleanPub ? `${cleanPub}, ` : ''}${cleanYear}.`
      };
    }
    if (sourceType === 'journal') {
      const volStr = volume ? `, vol. ${volume}` : '';
      const issStr = issue ? `, no. ${issue}` : '';
      const pageStr = pages ? `, pp. ${pages}` : '';
      return {
        html: `${who}"${cleanTitle}." <em>${cleanPub || 'Journal'}</em>${volStr}${issStr}, ${cleanYear}${pageStr}.${cleanUrl ? ` ${cleanUrl}.` : ''}`,
        plain: `${who}"${cleanTitle}." ${cleanPub || 'Journal'}${volStr}${issStr}, ${cleanYear}${pageStr}.${cleanUrl ? ` ${cleanUrl}.` : ''}`
      };
    }
    return {
      html: `${who}"${cleanTitle}." <em>${cleanPub || 'Web'}</em>, ${cleanYear}${cleanUrl ? `, ${cleanUrl}` : ''}.`,
      plain: `${who}"${cleanTitle}." ${cleanPub || 'Web'}, ${cleanYear}${cleanUrl ? `, ${cleanUrl}` : ''}.`
    };
  }

  if (style === 'Chicago') {
    const who = auth.mla ? `${auth.mla}. ` : '';
    if (sourceType === 'book') {
      return {
        html: `${who}<em>${cleanTitle}</em>. ${cleanPub ? `${cleanPub}, ` : ''}${cleanYear}.`,
        plain: `${who}${cleanTitle}. ${cleanPub ? `${cleanPub}, ` : ''}${cleanYear}.`
      };
    }
    return {
      html: `${who}"${cleanTitle}." ${cleanPub ? `<em>${cleanPub}</em>, ` : ''}${cleanYear}.${cleanUrl ? ` ${cleanUrl}.` : ''}`,
      plain: `${who}"${cleanTitle}." ${cleanPub ? `${cleanPub}, ` : ''}${cleanYear}.${cleanUrl ? ` ${cleanUrl}.` : ''}`
    };
  }

  // IEEE
  const whoIeee = auth.ieee ? `${auth.ieee}, ` : '';
  if (sourceType === 'book') {
    return {
      html: `${whoIeee}<em>${cleanTitle}</em>. ${cleanPub ? `${cleanPub}, ` : ''}${cleanYear}.`,
      plain: `${whoIeee}${cleanTitle}. ${cleanPub ? `${cleanPub}, ` : ''}${cleanYear}.`
    };
  }
  return {
    html: `${whoIeee}"${cleanTitle}," <em>${cleanPub || 'Online'}</em>, ${cleanYear}.${cleanUrl ? ` [Online]. Available: ${cleanUrl}` : ''}`,
    plain: `${whoIeee}"${cleanTitle}," ${cleanPub || 'Online'}, ${cleanYear}.${cleanUrl ? ` [Online]. Available: ${cleanUrl}` : ''}`
  };
}
