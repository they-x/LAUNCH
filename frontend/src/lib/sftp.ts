/**
 * Adresse qui ouvre un logiciel SFTP déjà connecté. WinSCP a son propre protocole. On n'y met pas l'empreinte du serveur :
 * les navigateurs encodent le « ; » qui la sépare du mot de passe, et WinSCP lirait un mot de passe faux.
 */
export function sftpLink({ host, port, user, password, folder, winscp }: { host: string; port: number; user: string; password: string; folder: string; winscp: boolean }) {
  return `${winscp ? 'winscp-' : ''}sftp://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${folder ? `${encodeURIComponent(folder)}/` : ''}`;
}
