import { APP_NAME } from '@dingen/core'

/**
 * The mails the server sends, in English and Dutch (plan 32). The language
 * is the app's language when the web app tells it, else the browser's
 * Accept-Language; anything else gets English.
 */

export const MAIL_LOCALES = ['en', 'nl'] as const
export type MailLocale = (typeof MAIL_LOCALES)[number]

/** `nl` for a Dutch app language or Accept-Language (`nl`, `nl-BE`, `nl;q=0.9, en`), else `en`. */
export function mailLocale(language: string | null | undefined): MailLocale {
  const first = (language ?? '').split(',')[0]?.trim().toLowerCase() ?? ''
  return first === 'nl' || first.startsWith('nl-') || first.startsWith('nl;') ? 'nl' : 'en'
}

interface Mail {
  subject: string
  text: string
}

export function resetMail(locale: MailLocale, email: string, link: string): Mail {
  if (locale === 'nl') {
    return {
      subject: `Kies een nieuw wachtwoord voor ${APP_NAME}`,
      text: [
        `Iemand heeft gevraagd om het wachtwoord van je ${APP_NAME}-account (${email}) opnieuw in te stellen.`,
        '',
        'Kies een nieuw wachtwoord met deze link. Hij werkt één keer, een uur lang:',
        link,
        '',
        'Heb je dit niet gevraagd? Dan kun je deze mail negeren; je wachtwoord blijft hetzelfde.',
      ].join('\n'),
    }
  }
  return {
    subject: `Choose a new password for ${APP_NAME}`,
    text: [
      `Someone asked to reset the password of your ${APP_NAME} account (${email}).`,
      '',
      'Choose a new password with this link. It works once, for one hour:',
      link,
      '',
      "Didn't ask for this? Then you can ignore this mail; your password stays the same.",
    ].join('\n'),
  }
}

export function testMail(locale: MailLocale): Mail {
  if (locale === 'nl') {
    return {
      subject: `Testmail van ${APP_NAME}`,
      text: `Dit is een testmail van ${APP_NAME}. Mail versturen werkt.`,
    }
  }
  return {
    subject: `Test mail from ${APP_NAME}`,
    text: `This is a test mail from ${APP_NAME}. Sending mail works.`,
  }
}

export interface InvitationRequestDetails {
  /** The requester's address; replies go there. */
  email: string
  /** One line, or empty. */
  name: string
  /** Plain text, or empty. */
  message: string
  /** The address already has an account on this server. */
  hasAccount: boolean
  /** Where the administrator makes an invitation, or null without a public address. */
  settingsLink: string | null
}

/** To the administrator: someone asks for an invitation. The message is quoted, line by line. */
export function invitationRequestMail(locale: MailLocale, details: InvitationRequestDetails): Mail {
  const nl = locale === 'nl'
  const quoted = details.message
    ? details.message.split('\n').map((line) => (line ? `> ${line}` : '>'))
    : []
  const lines = [
    nl
      ? `Iemand vraagt om een uitnodiging voor ${APP_NAME}.`
      : `Someone asks for an invitation to ${APP_NAME}.`,
    '',
    `${nl ? 'E-mailadres' : 'Email address'}: ${details.email}`,
    ...(details.name ? [`${nl ? 'Naam' : 'Name'}: ${details.name}`] : []),
    ...(details.hasAccount
      ? [
          nl
            ? 'Dit adres heeft al een account op deze server.'
            : 'This address already has an account on this server.',
        ]
      : []),
    ...(quoted.length > 0 ? ['', nl ? 'Hun bericht:' : 'Their message:', ...quoted] : []),
    '',
    nl
      ? 'Wil je deze persoon uitnodigen? Maak een uitnodigingslink bij Instellingen > Beheer > Registratie en stuur die terug; een antwoord op deze mail gaat naar het adres hierboven.'
      : 'To invite this person, create an invitation link in Settings > Administration > Registration and send it back; a reply to this mail goes to the address above.',
    ...(details.settingsLink ? [details.settingsLink] : []),
    '',
    nl
      ? 'Dit komt van het inlogscherm en is door de aanvrager zelf ingevuld; de server heeft het adres niet gecontroleerd.'
      : 'This comes from the sign-in screen and was filled in by the requester; the server has not verified the address.',
  ]
  return {
    subject: nl
      ? `Verzoek om een uitnodiging voor ${APP_NAME}: ${details.email}`
      : `Invitation request for ${APP_NAME}: ${details.email}`,
    text: lines.join('\n'),
  }
}
