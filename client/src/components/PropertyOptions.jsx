/** The options of a property list, as a group of apartments and a group of shops */
export default function PropertyOptions({ properties }) {
  return [['apartment', 'Apartments'], ['shop', 'Shops']].map(([type, label]) => {
    const group = properties.filter((p) => p.type === type);
    return (
      group.length > 0 && (
        <optgroup key={type} label={label}>
          {group.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </optgroup>
      )
    );
  });
}
