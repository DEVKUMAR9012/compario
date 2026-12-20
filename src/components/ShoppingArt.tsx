import { BellRing, IndianRupee, TrendingDown } from 'lucide-react';
import './shopping-art.css';

export default function ShoppingArt() {
  return (
    <div className="shopping-art" aria-hidden="true">
      <div className="shop-orbit" />
      <svg viewBox="0 0 480 380" fill="none" className="relative w-full">
        <defs>
          <linearGradient id="bag-front" x1="0" x2=".85" y1="0" y2="1">
            <stop stopColor="#7df6ca"/><stop offset=".28" stopColor="#34d5a4"/>
            <stop offset=".72" stopColor="#06ab7c"/><stop offset="1" stopColor="#058360"/>
          </linearGradient>
          <linearGradient id="bag-fold" x1="0" y1="0" x2=".6" y2="1">
            <stop stopColor="#047857"/><stop offset="1" stopColor="#014a40"/>
          </linearGradient>
          <linearGradient id="bag-handle" x1="0" x2=".5" y1="0" y2="1">
            <stop stopColor="#41516b"/><stop offset="1" stopColor="#0b1529"/>
          </linearGradient>
          <radialGradient id="bag-base">
            <stop stopColor="#046b55" stopOpacity=".32"/><stop offset="1" stopColor="#046b55" stopOpacity="0"/>
          </radialGradient>
          <path id="bag-star" d="M0-13Q1-1 12 0Q1 1 0 13Q-1 1-12 0Q-1-1 0-13"/>
        </defs>
        <ellipse cx="244" cy="339" rx="146" ry="20" fill="url(#bag-base)"/>
        <g className="bag-lift">
          <g transform="rotate(-8 242 203)">
            <path d="M224 129V97a45 45 0 0 1 90 0v42" stroke="#075f52" strokeWidth="13"/>
            <path d="m135 115 54-14 164 12-28 25z" fill="#024d41"/>
            <path d="m320 127 33-14 17 165q1 7-5 11l-45 32z" fill="url(#bag-fold)"/>
            <path d="m342 140 6 128-25 44 42-26z" fill="#0a9270"/>
            <path d="M140 114l177 12q8 1 8 10l4 175q0 13-12 11l-187-20q-12-2-11-13l13-167q1-9 8-8Z" fill="url(#bag-front)" stroke="#48dcb0" strokeWidth="2"/>
            <path d="m139 116 179 12" stroke="#cdffea" strokeWidth="3" strokeLinecap="round"/>
            <g fill="#06654f" stroke="#5be8b8" strokeWidth="2">
              <circle cx="182" cy="149" r="10"/><circle cx="277" cy="155" r="10"/>
            </g>
            <path d="M182 149V109c0-69 95-62 95 5v41" stroke="url(#bag-handle)" strokeWidth="14" strokeLinecap="round"/>
            <path d="M178 143v-36c0-68 95-65 95 9" stroke="#fff" strokeOpacity=".22" strokeWidth="2" strokeLinecap="round"/>
            <g transform="translate(220 222) rotate(7)">
              <path d="M-20-25h44M-20-10h44M-12-25C15-25 14 4-12 4h-6l30 30" stroke="#fff" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round"/>
            </g>
            <path d="M280 153q-6-57 45-13" stroke="#183447" strokeWidth="3"/>
            <g className="bag-tag">
              <path d="m325 129 31 22q5 4 4 10l-13 65q-2 9-12 7l-52-11q-9-2-7-11l14-66q1-6 7-8l20-9q4-2 8 1Z" fill="#063529" opacity=".15" transform="translate(-5 7)"/>
              <path d="m325 129 31 22q5 4 4 10l-13 65q-2 9-12 7l-52-11q-9-2-7-11l14-66q1-6 7-8l20-9q4-2 8 1Z" fill="#fff" stroke="#e2e8f0"/>
              <circle cx="321" cy="144" r="5" fill="#174739"/>
              <g stroke="#0b1831" strokeWidth="6" strokeLinecap="round">
                <circle cx="308" cy="172" r="6"/><circle cx="323" cy="200" r="6"/>
                <path d="m297 197 37-22"/>
              </g>
            </g>
          </g>
        </g>
        <use href="#bag-star" transform="translate(126 73)" fill="#059669"/>
        <use href="#bag-star" transform="translate(356 58) scale(.7)" fill="#f59e0b"/>
        <use href="#bag-star" transform="translate(400 260) scale(1.4)" fill="#10b981"/>
        <use href="#bag-star" transform="translate(84 225) scale(.8)" fill="#fbbf24"/>
      </svg>
      <span className="art-tile art-bell"><BellRing /></span>
      <span className="art-tile art-drop"><TrendingDown /></span>
      <span className="art-tile art-coin"><IndianRupee /></span>
    </div>
  );
}
