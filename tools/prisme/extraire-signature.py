"""Détourer la signature dans les deux photographies Lueur Douce du 25 novembre.

Usage : python3 extraire-signature.py paysage-4K.png portrait-2160x4680.png sortie
Dépendances : Pillow, NumPy, opencv-python. Le fichier decoupe-source.svg se trouve
à côté du script. Ses tracés utilisent les commandes SVG absolues M, L, Q et Z.
"""
import argparse
from hashlib import sha256
from pathlib import Path
import re
import xml.etree.ElementTree as ET

import cv2
import numpy as np
from PIL import Image


def flatten_path(path):
    """Discrétiser les arêtes et biseaux pour une couverture sous-pixel."""
    tokens = iter(re.findall(r'[A-Za-z]|[-+]?(?:\d*\.\d+|\d+)', path))
    contours, points = [], []
    def xy():
        return np.array([float(next(tokens)), float(next(tokens))])
    for op in tokens:
        if op in ('M', 'L'):
            points.append(xy())
        elif op == 'Q':
            start, ctrl, end = points[-1], xy(), xy()
            length = np.linalg.norm(ctrl-start) + np.linalg.norm(end-ctrl)
            for u in np.linspace(0, 1, max(3, int(length * 2)))[1:]:
                points.append((1-u)**2 * start + 2*(1-u)*u * ctrl + u*u*end)
        elif op == 'Z':
            contours.append(np.array(points))
            points = []
        else:
            raise ValueError(f'Commande de masque inconnue : {op}')
    assert not points and contours
    return contours


def extend_tip(landscape, portrait):
    """Enregistrer les trois angles des tubes, puis fondre les 8 derniers px."""
    factor = landscape.shape[1] / 1600
    width = round(1640 * factor)
    # Trois angles du front de cristal sur le portrait ramené à 1080 px :
    # pointe supérieure, coude droit du premier retour, angle supérieur gauche.
    phone_points = np.float32([[986.3,1143.1],[962.8,1217.6],[748.6,1145.3]]) * 2
    photo_points = np.float32([[1597.2,210.5],[1559.7,334.1],[1223.4,216.9]]) * factor
    registration = cv2.getAffineTransform(phone_points, photo_points)
    tip = cv2.warpAffine(portrait, registration, (width,landscape.shape[0]), flags=cv2.INTER_LANCZOS4)
    # Sous le tube, la photo paysage fournit encore toute la face extérieure.
    # Ce décalage local recale la lèvre supérieure du portrait sur celle du paysage.
    y, x = np.indices(tip.shape[:2], dtype=np.float32)
    dy = np.clip((211 - y / factor) / 18, 0, 1) * (2.4 * factor)
    tip = cv2.remap(tip, x, y-dy, cv2.INTER_LANCZOS4)
    end = landscape.shape[1]
    start = round(1592 * factor)
    tip[:, :start] = landscape[:, :start]
    mix = np.linspace(0,1,end-start,dtype=np.float32)[None,:,None]
    tip[:, start:end] = np.rint((1-mix) * landscape[:,start:end] + mix * tip[:,start:end])
    return tip


def export(path_data, photo, name, canvas, target, output_dir):
    contours = flatten_path(path_data)
    points = np.concatenate(contours)
    minimum, maximum = points.min(axis=0), points.max(axis=0)
    scale = min(target[0] / (maximum[0]-minimum[0]),target[1] / (maximum[1]-minimum[1]))
    center = np.asarray(canvas) / 2
    shift = center - scale * ((maximum+minimum)/2)
    # Le maître couleur et le maître monochrome ont strictement la même pose.
    source_scale = photo.shape[0] / 900
    affine = np.array([[scale/source_scale, 0, shift[0]],[0, scale/source_scale, shift[1]]])
    colors = cv2.warpAffine(photo, affine, canvas, flags=cv2.INTER_LANCZOS4)
    factor = 3
    alpha = np.zeros((canvas[1]*factor, canvas[0]*factor), dtype=np.uint8)
    raster = [np.int32(np.round((piece * scale + shift) * factor * 16)) for piece in contours]
    cv2.fillPoly(alpha, raster, 255, lineType=cv2.LINE_AA, shift=4)
    alpha = cv2.resize(alpha, canvas, interpolation=cv2.INTER_AREA)
    rgba = np.dstack((colors,alpha))
    rgba[alpha == 0,:3] = 0
    Image.fromarray(rgba).save(output_dir / f'lueur-douce-{name}.png', compress_level=9)
    transform = f'matrix({scale:.9f} 0 0 {scale:.9f} {shift[0]:.9f} {shift[1]:.9f})'
    title = 'NXT5' if name == 'mot' else '5 NXT5'
    (output_dir / f'lueur-douce-{name}.svg').write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{canvas[0]}" height="{canvas[1]}" viewBox="0 0 {canvas[0]} {canvas[1]}">'
        f'<title>{title}</title><path fill="currentColor" fill-rule="evenodd" transform="{transform}" d="{path_data.strip()}"/></svg>\n'
    )


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('paysage',type=Path)
    parser.add_argument('portrait',type=Path)
    parser.add_argument('sortie',type=Path)
    args=parser.parse_args()
    if sha256(args.paysage.read_bytes()).hexdigest() != 'b446ab00f863c838dcd392c7f7d526d28b34731229e3513e8180aeed994d80a4':
        raise ValueError('Le master paysage 4K du 25 novembre est requis.')
    if sha256(args.portrait.read_bytes()).hexdigest() != 'e693a010668a5184b83de1e16c13fd075361a028ef8cd29ba6113a45b310f8d0':
        raise ValueError('Le master portrait du 25 novembre est requis.')
    landscape=np.asarray(Image.open(args.paysage).convert('RGB'))
    portrait=np.asarray(Image.open(args.portrait).convert('RGB'))
    if portrait.shape[:2] != (4680,2160):
        raise ValueError('Le master portrait 2160 × 4680 du 25 novembre est requis.')
    source=extend_tip(landscape, portrait)
    masks=ET.parse(Path(__file__).with_name('decoupe-source.svg')).getroot()
    paths={node.get('id'):node.get('d') for node in masks.iter('{http://www.w3.org/2000/svg}path')}
    args.sortie.mkdir(parents=True,exist_ok=True)
    export(paths['mot'],source,'mot',(1600,600),(1512,540),args.sortie)
    export(paths['cinq'],source,'cinq',(2048,2048),(1846,1760),args.sortie)


if __name__ == '__main__':
    main()
