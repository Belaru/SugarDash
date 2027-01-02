import type { CSSProperties } from 'react';
import candy from '../assets/sweets/candy.png?no-inline';
import cake from '../assets/sweets/cake.png?no-inline';
import cookies from '../assets/sweets/cookies.png?no-inline';
import cupcake from '../assets/sweets/cupcake.png?no-inline';
import donut from '../assets/sweets/donut.png?no-inline';
import iceCream from '../assets/sweets/ice-cream.png?no-inline';
import './SweetsBackground.css';

// Stagger the rows and keep a few treats in the margins of wide dashboards.
const rows = [
  [donut, candy, cupcake, iceCream, cake, cookies],
  [iceCream, cake, cookies, donut, candy, cupcake],
  [candy, cupcake, donut, cookies, iceCream, cake],
  [cookies, iceCream, cake, cupcake, donut, candy],
  [cupcake, donut, candy, cake, cookies, iceCream],
];

export function SweetsBackground() {
  return (
    <div className="sweets-background" aria-hidden="true">
      {rows.map((row, y) => row.map((src, x) => {
        const i = y * row.length + x;
        const edge = x === 0 || x === row.length - 1;
        const style = {
          left: [3, 20, 40, 60, 80, 97][x] + (edge ? 0 : y % 2 ? 4 : -4) + '%',
          top: 10 + y * 20 + ((i * 7) % 9 - 4) + '%',
          width: Math.round((22 + (i * 7) % 15) * 1.35),
          animationDuration: 13 + (i * 3) % 10 + 's',
          animationDelay: -(i * 5 % 17) + 's',
          '--drift': (i % 2 ? -1 : 1) * (edge ? 1.3 : 4) + 'vw',
        } as CSSProperties;
        return <img key={i} src={src} alt="" style={style} />;
      }))}
    </div>
  );
}
