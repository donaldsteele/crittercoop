import type { CoopState } from '../../core/types';
import { NavBar } from '../components/NavBar';

/** `#/pet/<id>/postcard[/<index>]`: a placeholder until the postcard maker arrives. */
export function PostcardScreen({ c, id }: { c: CoopState; id: string }) {
  const pet = c.pets[id]?.pet;
  return (
    <main class="screen">
      <h2>Postcard</h2>
      <p>{pet ? `Postcards for ${pet.name} are coming soon.` : "That pet isn't here."}</p>
      <a href={pet ? `#/pet/${id}` : '#/'}>Back</a>
      <NavBar current="postcard" />
    </main>
  );
}
