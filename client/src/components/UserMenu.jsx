export function Avatar({ user }) {
  return user.photo ? (
    <img className="avatar" src={user.photo} alt="" />
  ) : (
    <span className="avatar" aria-hidden="true">
      {user.username[0].toUpperCase()}
    </span>
  );
}

export default function UserMenu({ user, onLogout }) {
  return (
    <div className="user-menu">
      <Avatar user={user} />
      <span className="user-name">
        {user.username}
        <small>{user.role === 'admin' ? 'Admin' : 'Staff'}</small>
      </span>
      <button onClick={onLogout}>Log out</button>
    </div>
  );
}
