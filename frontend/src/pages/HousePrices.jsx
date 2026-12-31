import BackButton from "../components/BackButton";
import Listings from "./Listings";
import "./housePrices.css";

export default function HousePrices(){
  return <main className="hp"><div className="hp-wrap">
    <header><BackButton/>法拍房<span>深圳及周边 · 房天下</span></header>
    <Listings/>
  </div></main>;
}
