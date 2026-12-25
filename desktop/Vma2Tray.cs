using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

namespace VirtualGrandMA2Tray
{
    static class NativeMessages
    {
        public static readonly int HWND_BROADCAST = 0xFFFF;
        public static readonly int ShowExistingWindow = RegisterWindowMessage("VirtualGrandMA2ConsoleServer_ShowWindow");

        [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Auto)]
        public static extern int RegisterWindowMessage(string lpString);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool PostMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern bool SetForegroundWindow(IntPtr hWnd);
    }

    static class Program
    {
        private static Mutex _singleInstanceMutex;

        [STAThread]
        static void Main(string[] args)
        {
            try
            {
                // Enable TLS 1.2 for GitHub Releases HTTPS on .NET Framework 4.x
                ServicePointManager.SecurityProtocol |= (SecurityProtocolType)3072;
            }
            catch
            {
                // ignore on unsupported runtime
            }

            bool createdNew;
            _singleInstanceMutex = new Mutex(true, "VirtualGrandMA2ConsoleServer_SingleInstance", out createdNew);
            if (!createdNew)
            {
                // Wake up the existing tray instance and bring its window to front.
                NativeMessages.PostMessage(
                    new IntPtr(NativeMessages.HWND_BROADCAST),
                    NativeMessages.ShowExistingWindow,
                    IntPtr.Zero,
                    IntPtr.Zero
                );
                return;
            }

            bool startInTray = false;
            if (args != null)
            {
                foreach (string arg in args)
                {
                    if (string.Equals(arg, "--tray", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(arg, "--minimized", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(arg, "-tray", StringComparison.OrdinalIgnoreCase))
                    {
                        startInTray = true;
                        break;
                    }
                }
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new TrayControlForm(startInTray));
            GC.KeepAlive(_singleInstanceMutex);
        }
    }

    static class HubColors
    {
        public static readonly Color Bg = Color.FromArgb(15, 15, 15);              // #0f0f0f
        public static readonly Color TitleBar = Color.FromArgb(18, 18, 18);        // #121212
        public static readonly Color Surface = Color.FromArgb(30, 30, 30);         // #1e1e1e
        public static readonly Color SurfaceSoft = Color.FromArgb(24, 24, 24);     // #181818
        public static readonly Color InputBg = Color.FromArgb(17, 17, 17);         // #111111
        public static readonly Color Border = Color.FromArgb(51, 51, 51);          // #333333
        public static readonly Color Divider = Color.FromArgb(42, 42, 42);         // #2a2a2a
        public static readonly Color Text = Color.FromArgb(224, 224, 224);         // #e0e0e0
        public static readonly Color TextBright = Color.FromArgb(255, 255, 255);   // #ffffff
        public static readonly Color TextMuted = Color.FromArgb(160, 160, 160);    // #a0a0a0
        public static readonly Color TextDim = Color.FromArgb(115, 115, 115);      // #737373
        public static readonly Color FooterDim = Color.FromArgb(102, 102, 102);    // #666666

        public static readonly Color Accent = Color.FromArgb(253, 216, 53);        // #fdd835
        public static readonly Color AccentHover = Color.FromArgb(255, 235, 59);   // #ffeb3b
        public static readonly Color AccentSoftText = Color.FromArgb(255, 245, 157); // #fff59d
        public static readonly Color Success = Color.FromArgb(0, 230, 118);        // #00e676
        public static readonly Color Warning = Color.FromArgb(255, 167, 38);       // #ffa726
        public static readonly Color Danger = Color.FromArgb(255, 82, 82);         // #ff5252
        public static readonly Color Info = Color.FromArgb(41, 182, 246);          // #29b6f6
    }

    static class HubDraw
    {
        public static GraphicsPath RoundedRect(Rectangle bounds, int radius)
        {
            GraphicsPath path = new GraphicsPath();
            if (radius <= 0)
            {
                path.AddRectangle(bounds);
                return path;
            }
            int d = radius * 2;
            if (d > bounds.Width) d = bounds.Width;
            if (d > bounds.Height) d = bounds.Height;
            path.AddArc(bounds.X, bounds.Y, d, d, 180, 90);
            path.AddArc(bounds.Right - d, bounds.Y, d, d, 270, 90);
            path.AddArc(bounds.Right - d, bounds.Bottom - d, d, d, 0, 90);
            path.AddArc(bounds.X, bounds.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }

        public static Color WithAlpha(Color color, int alpha)
        {
            if (alpha < 0) alpha = 0;
            if (alpha > 255) alpha = 255;
            return Color.FromArgb(alpha, color.R, color.G, color.B);
        }
    }

    class RoundedCardPanel : Panel
    {
        public int CornerRadius { get; set; }
        public Color FillColor { get; set; }
        public Color BorderColor { get; set; }
        public int BorderThickness { get; set; }

        public RoundedCardPanel()
        {
            CornerRadius = 12;
            FillColor = HubColors.Surface;
            BorderColor = HubColors.Border;
            BorderThickness = 1;
            DoubleBuffered = true;
            SetStyle(
                ControlStyles.AllPaintingInWmPaint |
                ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.ResizeRedraw |
                ControlStyles.SupportsTransparentBackColor |
                ControlStyles.UserPaint,
                true
            );
            BackColor = Color.Transparent;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            Rectangle rect = new Rectangle(0, 0, Width - 1, Height - 1);
            using (GraphicsPath path = HubDraw.RoundedRect(rect, CornerRadius))
            {
                using (SolidBrush fill = new SolidBrush(FillColor))
                {
                    e.Graphics.FillPath(fill, path);
                }
                if (BorderThickness > 0)
                {
                    using (Pen pen = new Pen(BorderColor, BorderThickness))
                    {
                        e.Graphics.DrawPath(pen, path);
                    }
                }
            }
        }
    }

    class HubTextBox : Control
    {
        private readonly TextBox _inner;
        private readonly Label _eyeBtn;
        private bool _focused;
        private bool _isPassword;
        private bool _revealed;

        public override string Text
        {
            get { return _inner.Text; }
            set { _inner.Text = value ?? ""; }
        }

        public bool UsePassword
        {
            get { return _isPassword; }
            set
            {
                _isPassword = value;
                _inner.UseSystemPasswordChar = value && !_revealed;
                if (_eyeBtn != null) _eyeBtn.Visible = value;
                LayoutInner();
            }
        }

        public int CornerRadius { get; set; }

        public HubTextBox()
        {
            CornerRadius = 8;
            DoubleBuffered = true;
            SetStyle(
                ControlStyles.AllPaintingInWmPaint |
                ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.ResizeRedraw |
                ControlStyles.SupportsTransparentBackColor |
                ControlStyles.UserPaint,
                true
            );
            BackColor = Color.Transparent;
            Cursor = Cursors.IBeam;

            _inner = new TextBox();
            _inner.BorderStyle = BorderStyle.None;
            _inner.BackColor = HubColors.InputBg;
            _inner.ForeColor = HubColors.TextBright;
            _inner.Font = new Font("Consolas", 9.5F, FontStyle.Regular);
            _inner.GotFocus += delegate { _focused = true; Invalidate(); };
            _inner.LostFocus += delegate { _focused = false; Invalidate(); };
            Controls.Add(_inner);

            _eyeBtn = new Label();
            _eyeBtn.Text = "Show";
            _eyeBtn.Font = new Font("Segoe UI", 7F, FontStyle.Bold);
            _eyeBtn.ForeColor = HubColors.TextDim;
            _eyeBtn.BackColor = HubColors.InputBg;
            _eyeBtn.TextAlign = ContentAlignment.MiddleCenter;
            _eyeBtn.Cursor = Cursors.Hand;
            _eyeBtn.Visible = false;
            _eyeBtn.MouseEnter += delegate { _eyeBtn.ForeColor = HubColors.Accent; };
            _eyeBtn.MouseLeave += delegate { _eyeBtn.ForeColor = _revealed ? HubColors.Accent : HubColors.TextDim; };
            _eyeBtn.Click += delegate
            {
                _revealed = !_revealed;
                _inner.UseSystemPasswordChar = _isPassword && !_revealed;
                _eyeBtn.Text = _revealed ? "Hide" : "Show";
                _eyeBtn.ForeColor = _revealed ? HubColors.Accent : HubColors.TextDim;
                _inner.Focus();
            };
            Controls.Add(_eyeBtn);

            Click += delegate { _inner.Focus(); };
            Size = new Size(180, 34);
            LayoutInner();
        }

        private void LayoutInner()
        {
            if (_inner == null) return;
            int rightPad = _isPassword ? 44 : 10;
            int innerW = Math.Max(20, Width - 12 - rightPad);
            int innerH = _inner.PreferredHeight;
            _inner.Location = new Point(11, Math.Max(4, (Height - innerH) / 2));
            _inner.Size = new Size(innerW, innerH);
            if (_eyeBtn != null)
            {
                _eyeBtn.Location = new Point(Width - 40, 4);
                _eyeBtn.Size = new Size(34, Math.Max(12, Height - 8));
            }
        }

        protected override void OnResize(EventArgs e)
        {
            base.OnResize(e);
            LayoutInner();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            Rectangle rect = new Rectangle(0, 0, Width - 1, Height - 1);
            Color border = _focused ? HubColors.Accent : Color.FromArgb(62, 62, 66);
            using (GraphicsPath path = HubDraw.RoundedRect(rect, CornerRadius))
            {
                using (SolidBrush fill = new SolidBrush(HubColors.InputBg))
                {
                    e.Graphics.FillPath(fill, path);
                }
                using (Pen pen = new Pen(border, _focused ? 1.5f : 1f))
                {
                    e.Graphics.DrawPath(pen, path);
                }
            }
        }
    }

    enum HubButtonStyle
    {
        GhostOutline,
        PrimaryYellow,
        PullGreen,
        SendBlue,
        DangerRed
    }

    class HubButton : Control
    {
        private HubButtonStyle _style = HubButtonStyle.GhostOutline;
        private bool _hover;
        private bool _pressed;

        public HubButtonStyle ButtonStyle
        {
            get { return _style; }
            set { _style = value; Invalidate(); }
        }

        public int CornerRadius { get; set; }

        public HubButton()
        {
            CornerRadius = 8;
            Cursor = Cursors.Hand;
            Font = new Font("Segoe UI", 8.75F, FontStyle.Bold);
            TabStop = true;
            DoubleBuffered = true;
            SetStyle(
                ControlStyles.AllPaintingInWmPaint |
                ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.ResizeRedraw |
                ControlStyles.Selectable |
                ControlStyles.SupportsTransparentBackColor |
                ControlStyles.UserPaint,
                true
            );
            BackColor = Color.Transparent;
        }

        protected override void OnMouseEnter(EventArgs e)
        {
            base.OnMouseEnter(e);
            _hover = true;
            Invalidate();
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            _hover = false;
            _pressed = false;
            Invalidate();
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            if (e.Button == MouseButtons.Left)
            {
                _pressed = true;
                Invalidate();
            }
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            base.OnMouseUp(e);
            _pressed = false;
            Invalidate();
        }

        protected override void OnTextChanged(EventArgs e)
        {
            base.OnTextChanged(e);
            Invalidate();
        }

        protected override void OnEnabledChanged(EventArgs e)
        {
            base.OnEnabledChanged(e);
            Cursor = Enabled ? Cursors.Hand : Cursors.Default;
            Invalidate();
        }

        protected override void OnKeyDown(KeyEventArgs e)
        {
            base.OnKeyDown(e);
            if (e.KeyCode == Keys.Enter || e.KeyCode == Keys.Space)
            {
                OnClick(EventArgs.Empty);
                e.Handled = true;
            }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

            Color bg;
            Color border;
            Color fg;

            switch (_style)
            {
                case HubButtonStyle.PrimaryYellow:
                    bg = HubDraw.WithAlpha(HubColors.Accent, _pressed ? 70 : (_hover ? 52 : 28));
                    border = HubDraw.WithAlpha(HubColors.Accent, _hover ? 165 : 95);
                    fg = _hover ? HubColors.AccentHover : HubColors.Accent;
                    break;
                case HubButtonStyle.PullGreen:
                    bg = HubDraw.WithAlpha(HubColors.Success, _pressed ? 70 : (_hover ? 50 : 26));
                    border = HubDraw.WithAlpha(HubColors.Success, _hover ? 160 : 90);
                    fg = HubColors.Success;
                    break;
                case HubButtonStyle.SendBlue:
                    bg = HubDraw.WithAlpha(HubColors.Info, _pressed ? 70 : (_hover ? 50 : 26));
                    border = HubDraw.WithAlpha(HubColors.Info, _hover ? 160 : 90);
                    fg = HubColors.Info;
                    break;
                case HubButtonStyle.DangerRed:
                    bg = HubDraw.WithAlpha(HubColors.Danger, _pressed ? 72 : (_hover ? 52 : 26));
                    border = HubDraw.WithAlpha(HubColors.Danger, _hover ? 165 : 95);
                    fg = HubColors.Danger;
                    break;
                default:
                    bg = HubDraw.WithAlpha(Color.White, _pressed ? 30 : (_hover ? 20 : 8));
                    border = _hover ? Color.FromArgb(105, 105, 105) : HubColors.Border;
                    fg = _hover ? HubColors.TextBright : HubColors.TextMuted;
                    break;
            }

            if (!Enabled)
            {
                bg = HubDraw.WithAlpha(Color.White, 6);
                border = Color.FromArgb(44, 44, 44);
                fg = Color.FromArgb(95, 95, 95);
            }

            Rectangle rect = new Rectangle(0, 0, Width - 1, Height - 1);
            using (GraphicsPath path = HubDraw.RoundedRect(rect, CornerRadius))
            {
                using (SolidBrush b = new SolidBrush(bg))
                {
                    g.FillPath(b, path);
                }
                using (Pen p = new Pen(border, 1f))
                {
                    g.DrawPath(p, path);
                }
            }

            using (SolidBrush tb = new SolidBrush(fg))
            {
                StringFormat sf = new StringFormat();
                sf.Alignment = StringAlignment.Center;
                sf.LineAlignment = StringAlignment.Center;
                sf.Trimming = StringTrimming.EllipsisCharacter;
                RectangleF textRect = new RectangleF(4, _pressed ? 1 : 0, Width - 8, Height);
                g.DrawString(Text, Font, tb, textRect, sf);
            }
        }
    }

    class HubStatusPill : Control
    {
        private Color _accent = HubColors.TextMuted;
        private bool _showDot = true;

        public Color AccentColor
        {
            get { return _accent; }
            set { _accent = value; Invalidate(); }
        }

        public bool ShowDot
        {
            get { return _showDot; }
            set { _showDot = value; Invalidate(); }
        }

        public HubStatusPill()
        {
            Font = new Font("Segoe UI", 7F, FontStyle.Bold);
            DoubleBuffered = true;
            SetStyle(
                ControlStyles.AllPaintingInWmPaint |
                ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.ResizeRedraw |
                ControlStyles.SupportsTransparentBackColor |
                ControlStyles.UserPaint,
                true
            );
            BackColor = Color.Transparent;
        }

        protected override void OnTextChanged(EventArgs e)
        {
            base.OnTextChanged(e);
            Invalidate();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

            Rectangle rect = new Rectangle(0, 0, Width - 1, Height - 1);
            int radius = Math.Max(4, (Height - 1) / 2);

            using (GraphicsPath path = HubDraw.RoundedRect(rect, radius))
            {
                using (SolidBrush bg = new SolidBrush(HubDraw.WithAlpha(_accent, 28)))
                {
                    g.FillPath(bg, path);
                }
                using (Pen border = new Pen(HubDraw.WithAlpha(_accent, 95), 1f))
                {
                    g.DrawPath(border, path);
                }
            }

            float leftPad = 8f;
            if (_showDot)
            {
                float dotSize = 6f;
                float dotY = (Height - dotSize) / 2f;
                using (SolidBrush glow = new SolidBrush(HubDraw.WithAlpha(_accent, 55)))
                {
                    g.FillEllipse(glow, leftPad - 2f, dotY - 2f, dotSize + 4f, dotSize + 4f);
                }
                using (SolidBrush dot = new SolidBrush(_accent))
                {
                    g.FillEllipse(dot, leftPad, dotY, dotSize, dotSize);
                }
                leftPad += dotSize + 5f;
            }

            using (SolidBrush tb = new SolidBrush(_accent))
            {
                StringFormat sf = new StringFormat();
                sf.Alignment = _showDot ? StringAlignment.Near : StringAlignment.Center;
                sf.LineAlignment = StringAlignment.Center;
                sf.FormatFlags = StringFormatFlags.NoWrap;
                RectangleF textRect = _showDot
                    ? new RectangleF(leftPad, 0, Width - leftPad - 6f, Height)
                    : new RectangleF(4f, 0, Width - 8f, Height);
                g.DrawString(Text, Font, tb, textRect, sf);
            }
        }
    }

    class HubSectionHeader : Control
    {
        public HubSectionHeader()
        {
            Font = new Font("Segoe UI", 7.25F, FontStyle.Bold);
            ForeColor = Color.FromArgb(136, 136, 136);
            DoubleBuffered = true;
            SetStyle(
                ControlStyles.AllPaintingInWmPaint |
                ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.ResizeRedraw |
                ControlStyles.SupportsTransparentBackColor |
                ControlStyles.UserPaint,
                true
            );
            BackColor = Color.Transparent;
        }

        protected override void OnTextChanged(EventArgs e)
        {
            base.OnTextChanged(e);
            Invalidate();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

            string title = (Text ?? "").ToUpperInvariant();
            SizeF textSize = g.MeasureString(title, Font);
            float yCenter = Height / 2f;

            using (SolidBrush tb = new SolidBrush(ForeColor))
            {
                g.DrawString(title, Font, tb, 0f, yCenter - (textSize.Height / 2f) + 0.5f);
            }

            float lineStart = textSize.Width + 10f;
            if (lineStart < Width - 2)
            {
                using (Pen linePen = new Pen(Color.FromArgb(44, 44, 44), 1f))
                {
                    g.DrawLine(linePen, lineStart, yCenter, Width, yCenter);
                }
            }
        }
    }

    class HubToggleSwitch : Control
    {
        private bool _checked = true;
        private bool _hover;

        public event EventHandler CheckedChanged;

        public bool Checked
        {
            get { return _checked; }
            set
            {
                if (_checked == value) return;
                _checked = value;
                Invalidate();
                if (CheckedChanged != null) CheckedChanged(this, EventArgs.Empty);
            }
        }

        public HubToggleSwitch()
        {
            Font = new Font("Segoe UI", 7.75F, FontStyle.Bold);
            Cursor = Cursors.Hand;
            DoubleBuffered = true;
            SetStyle(
                ControlStyles.AllPaintingInWmPaint |
                ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.ResizeRedraw |
                ControlStyles.SupportsTransparentBackColor |
                ControlStyles.UserPaint,
                true
            );
            BackColor = Color.Transparent;
        }

        protected override void OnClick(EventArgs e)
        {
            base.OnClick(e);
            Checked = !Checked;
        }

        protected override void OnMouseEnter(EventArgs e)
        {
            base.OnMouseEnter(e);
            _hover = true;
            Invalidate();
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            _hover = false;
            Invalidate();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

            int switchW = 30;
            int switchH = 16;
            int switchX = Width - switchW - 1;
            int switchY = (Height - switchH) / 2;

            Color labelColor = _checked ? HubColors.AccentSoftText : (_hover ? HubColors.Text : HubColors.TextDim);
            using (SolidBrush lb = new SolidBrush(labelColor))
            {
                StringFormat sf = new StringFormat();
                sf.Alignment = StringAlignment.Far;
                sf.LineAlignment = StringAlignment.Center;
                g.DrawString(Text, Font, lb, new RectangleF(0, 0, switchX - 6, Height), sf);
            }

            Rectangle trackRect = new Rectangle(switchX, switchY, switchW, switchH);
            Color trackFill = _checked
                ? HubDraw.WithAlpha(HubColors.Accent, _hover ? 235 : 205)
                : Color.FromArgb(_hover ? 66 : 52, _hover ? 66 : 52, _hover ? 66 : 52);
            Color trackBorder = _checked
                ? HubColors.Accent
                : Color.FromArgb(85, 85, 85);

            using (GraphicsPath path = HubDraw.RoundedRect(trackRect, switchH / 2))
            {
                using (SolidBrush tb = new SolidBrush(trackFill))
                {
                    g.FillPath(tb, path);
                }
                using (Pen tp = new Pen(trackBorder, 1f))
                {
                    g.DrawPath(tp, path);
                }
            }

            int knobSize = 10;
            int knobY = switchY + 3;
            int knobX = _checked ? (switchX + switchW - knobSize - 3) : (switchX + 3);
            using (SolidBrush kb = new SolidBrush(_checked ? Color.FromArgb(18, 18, 18) : Color.FromArgb(190, 190, 190)))
            {
                g.FillEllipse(kb, knobX, knobY, knobSize, knobSize);
            }
        }
    }

    class HubTitleButton : Control
    {
        private bool _hover;
        private bool _isClose;

        public bool IsCloseButton
        {
            get { return _isClose; }
            set { _isClose = value; Invalidate(); }
        }

        public HubTitleButton()
        {
            Cursor = Cursors.Hand;
            DoubleBuffered = true;
            SetStyle(
                ControlStyles.AllPaintingInWmPaint |
                ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.ResizeRedraw |
                ControlStyles.SupportsTransparentBackColor |
                ControlStyles.UserPaint,
                true
            );
            BackColor = Color.Transparent;
        }

        protected override void OnMouseEnter(EventArgs e)
        {
            base.OnMouseEnter(e);
            _hover = true;
            Invalidate();
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            _hover = false;
            Invalidate();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;

            if (_hover)
            {
                Color hoverBg = _isClose ? Color.FromArgb(205, 50, 50) : Color.FromArgb(44, 44, 44);
                using (SolidBrush b = new SolidBrush(hoverBg))
                {
                    g.FillRectangle(b, 0, 0, Width, Height);
                }
            }

            Color fg = _hover ? Color.White : Color.FromArgb(165, 165, 165);
            int cx = Width / 2;
            int cy = Height / 2;
            using (Pen p = new Pen(fg, 1.35f))
            {
                p.StartCap = LineCap.Round;
                p.EndCap = LineCap.Round;
                if (_isClose)
                {
                    g.DrawLine(p, cx - 4.5f, cy - 4.5f, cx + 4.5f, cy + 4.5f);
                    g.DrawLine(p, cx + 4.5f, cy - 4.5f, cx - 4.5f, cy + 4.5f);
                }
                else
                {
                    g.DrawLine(p, cx - 5f, cy + 0.5f, cx + 5f, cy + 0.5f);
                }
            }
        }
    }

    class HubDarkColorTable : ProfessionalColorTable
    {
        public override Color MenuBorder { get { return HubColors.Border; } }
        public override Color MenuItemBorder { get { return Color.FromArgb(68, 68, 68); } }
        public override Color MenuItemSelected { get { return Color.FromArgb(45, 45, 45); } }
        public override Color MenuItemSelectedGradientBegin { get { return Color.FromArgb(45, 45, 45); } }
        public override Color MenuItemSelectedGradientEnd { get { return Color.FromArgb(45, 45, 45); } }
        public override Color ToolStripDropDownBackground { get { return HubColors.Surface; } }
        public override Color ImageMarginGradientBegin { get { return HubColors.Surface; } }
        public override Color ImageMarginGradientMiddle { get { return HubColors.Surface; } }
        public override Color ImageMarginGradientEnd { get { return HubColors.Surface; } }
        public override Color SeparatorDark { get { return HubColors.Divider; } }
        public override Color SeparatorLight { get { return HubColors.Divider; } }
    }

    class HubDarkMenuRenderer : ToolStripProfessionalRenderer
    {
        public HubDarkMenuRenderer() : base(new HubDarkColorTable())
        {
            RoundedEdges = false;
        }

        protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs e)
        {
            using (SolidBrush bg = new SolidBrush(HubColors.Surface))
            {
                e.Graphics.FillRectangle(bg, e.AffectedBounds);
            }
        }

        protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs e)
        {
            Rectangle r = new Rectangle(0, 0, e.AffectedBounds.Width - 1, e.AffectedBounds.Height - 1);
            using (Pen p = new Pen(HubColors.Border, 1))
            {
                e.Graphics.DrawRectangle(p, r);
            }
        }

        protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            if (e.Item.Enabled && e.Item.Selected)
            {
                Rectangle r = new Rectangle(4, 1, e.Item.Width - 8, e.Item.Height - 2);
                using (GraphicsPath path = HubDraw.RoundedRect(r, 5))
                {
                    using (SolidBrush b = new SolidBrush(Color.FromArgb(48, 48, 48)))
                    {
                        g.FillPath(b, path);
                    }
                    using (Pen p = new Pen(Color.FromArgb(72, 72, 72), 1))
                    {
                        g.DrawPath(p, path);
                    }
                }
            }
            if (e.Item.Tag is Color)
            {
                Color dotColor = (Color)e.Item.Tag;
                float dotSize = 7f;
                float dotX = 12f;
                float dotY = (e.Item.Height - dotSize) / 2f;
                using (SolidBrush glow = new SolidBrush(HubDraw.WithAlpha(dotColor, 55)))
                {
                    g.FillEllipse(glow, dotX - 2f, dotY - 2f, dotSize + 4f, dotSize + 4f);
                }
                using (SolidBrush db = new SolidBrush(dotColor))
                {
                    g.FillEllipse(db, dotX, dotY, dotSize, dotSize);
                }
            }
        }

        protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e)
        {
            if (e.Item.Tag is Color)
            {
                Rectangle rect = e.TextRectangle;
                int textStartX = 28;
                rect.X = textStartX;
                rect.Y = 0;
                rect.Height = e.Item.Height;
                rect.Width = Math.Max(0, e.Item.Width - textStartX - 10);
                // Draw directly so Enabled=false does not force washed-out disabled gray text.
                TextRenderer.DrawText(
                    e.Graphics,
                    e.Text,
                    e.TextFont,
                    rect,
                    HubColors.AccentSoftText,
                    TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.NoPrefix
                );
                return;
            }
            else if (!e.Item.Enabled)
            {
                e.TextColor = HubColors.TextDim;
            }
            else if (e.Item.Selected)
            {
                e.TextColor = HubColors.TextBright;
            }
            else
            {
                e.TextColor = HubColors.Text;
            }
            base.OnRenderItemText(e);
        }

        protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e)
        {
            using (Pen p = new Pen(HubColors.Divider, 1))
            {
                int y = e.Item.Height / 2;
                e.Graphics.DrawLine(p, 10, y, e.Item.Width - 10, y);
            }
        }
    }

    public class TrayControlForm : Form
    {
        private const int DefaultServerPort = 3000;
        private const string GitHubReleasesApiUrl = "https://api.github.com/repos/zokuse/ma2-focus/releases/latest";
        private const int MaxLogLines = 350;
        private const int WM_NCLBUTTONDOWN = 0xA1;
        private const int HTCAPTION = 0x2;
        private const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
        private const int DWMWCP_ROUND = 2;

        [DllImport("user32.dll")]
        private static extern bool ReleaseCapture();

        [DllImport("user32.dll")]
        private static extern IntPtr SendMessage(IntPtr hWnd, int Msg, int wParam, int lParam);

        [DllImport("dwmapi.dll")]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

        [DllImport("uxtheme.dll", ExactSpelling = true, CharSet = CharSet.Unicode)]
        private static extern int SetWindowTheme(IntPtr hwnd, string pszSubAppName, string pszSubIdList);

        [DllImport("user32.dll", CharSet = CharSet.Auto)]
        private static extern bool DestroyIcon(IntPtr handle);

        private string _runtimeDir;
        private string _nodeExe;
        private string _serverScript;
        private string _distDir;
        private bool _preparingRuntime;

        private Process _serverProcess;
        private readonly object _procLock = new object();
        private bool _isExiting;
        private bool _stoppingByUser;
        private bool _startInTray;
        private bool _allowInitialShow;
        private bool _startedOnce;
        private bool _shownTrayBalloon;
        private bool _lanMode = true;
        private bool _bindAdapterOnly;
        private int _serverPort = DefaultServerPort;
        private string _ma2Host = "127.0.0.1";
        private int _ma2Port = 30000;
        private string _ma2User = "administrator";
        private string _ma2Pass = "admin";
        private string _configPath;
        private bool _serverRunning;
        private bool _telnetConnected;
        private string _telnetState = "disconnected";
        private string _telnetHost = "127.0.0.1";
        private int _telnetPort = 30000;
        private string _telnetVersion = "";
        private string _telnetLastError = "";
        private bool _showSyncing;
        private string _showfileName = "";
        private int _showFixtureCount;
        private int _showPatchFixtureCount;
        private int _showGroupCount;
        private int _showPresetCount;
        private bool _artnetActive;
        private int _artnetUniverses;
        private int _artnetPollCount;
        private int _artnetDmxCount;
        private int _clientCount;
        private string _lastLoggedTelnetState = "";
        private DateTime _lastShownUtc = DateTime.MinValue;
        private DateTime _lastNotifyUtc = DateTime.MinValue;
        private Icon _currentTrayIcon;
        private string _currentTrayTooltip = "";
        private string _primaryLanUrl = "http://127.0.0.1:3000";
        private string _selectedAdapterIp; // null = auto (prioritizes MA-Net / Art-Net 2.x.x.x)

        private sealed class AdapterOption
        {
            public string Ip;
            public string InterfaceName;
            public bool IsLightingNet;
            public int Score;
        }

        private sealed class UpdateInfo
        {
            public string TagName;
            public string VersionText;
            public string HtmlUrl;
            public string Body;
            public string ExeName;
            public string ExeUrl;
            public long ExeSize;
            public string Sha256Url;
        }

        private string _appVersion = "v1.3.1";
        private UpdateInfo _availableUpdate;
        private bool _checkingUpdates;
        private bool _updateBalloonShown;
        private HubButton _updateBtn;
        private ToolStripMenuItem _menuCheckUpdates;

        private NotifyIcon _trayIcon;
        private ContextMenuStrip _trayMenu;
        private ToolStripMenuItem _menuStatusHeader;
        private ToolStripMenuItem _menuShowHide;
        private ToolStripMenuItem _menuRestartServer;
        private ToolStripMenuItem _menuToggleServer;
        private ToolStripMenuItem _menuOpenBrowser;
        private ToolStripMenuItem _menuCopyUrl;

        private HubStatusPill _portBadge;
        private HubStatusPill _serverPill;
        private Label _serverDetailLabel;
        private HubToggleSwitch _lanSwitch;
        private HubStatusPill _telnetPill;
        private Label _telnetDetailLabel;
        private Label _showfileDetailLabel;
        private HubStatusPill _clientsPill;
        private Label _clientsDetailLabel;
        private HubStatusPill _artnetPill;
        private Label _artnetDetailLabel;
        private Label _urlValueLabel;
        private PictureBox _inlineQrBox;
        private Bitmap _inlineQrBitmap;
        private string _inlineQrUrl = "";
        private TextBox _logBox;
        private HubButton _toggleBtn;
        private HubButton _restartBtn;
        private HubButton _resyncBtn;
        private HubButton _settingsBtn;
        private HubButton _qrBtn;
        private HubButton _openBtn;
        private HubButton _copyBtn;
        private HubButton _clearBtn;
        private HubButton _hideBtn;
        private System.Windows.Forms.Timer _pollTimer;

        private readonly Queue<string> _logLines = new Queue<string>();

        private Icon _baseIcon;
        private Bitmap _brandBitmap;
        private Icon _iconGreen;
        private Icon _iconAmber;
        private Icon _iconRed;

        public TrayControlForm() : this(false) { }

        public TrayControlForm(bool startInTray)
        {
            _startInTray = startInTray;
            _allowInitialShow = !startInTray;

            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            _runtimeDir = Path.Combine(baseDir, "runtime");
            _nodeExe = Path.Combine(_runtimeDir, "node.exe");
            _serverScript = Path.Combine(_runtimeDir, "server.cjs");
            _distDir = Path.Combine(_runtimeDir, "dist");
            _configPath = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "VirtualGrandMA2",
                "config.json"
            );
            LoadConfig();

            LoadBrandAssets();
            _iconGreen = CreateStatusIcon(HubColors.Success);
            _iconAmber = CreateStatusIcon(HubColors.Warning);
            _iconRed = CreateStatusIcon(HubColors.Danger);

            _appVersion = ReadEmbeddedVersion();
            InitializeUi();
            InitializeTray();
            RefreshPrimaryUrl();

            _pollTimer = new System.Windows.Forms.Timer();
            _pollTimer.Interval = 2500;
            _pollTimer.Tick += delegate { PollTelnetStatusAsync(); };
            _pollTimer.Start();

            // Silent passive check for updates once on startup (zero noise when offline at venues).
            ThreadPool.QueueUserWorkItem(delegate
            {
                Thread.Sleep(4500);
                if (!_isExiting) CheckForUpdatesAsync(false, null);
            });

            HandleCreated += OnFormHandleCreated;
            KeyPreview = true;
            KeyDown += delegate(object s, KeyEventArgs e)
            {
                if (e.KeyCode == Keys.Escape)
                {
                    e.SuppressKeyPress = true;
                    HideToTray();
                }
            };
            FormClosing += OnFormClosing;

            if (_startInTray)
            {
                // Ensure the window handle exists immediately so BeginInvoke/WndProc work
                // even before the window is ever shown.
                IntPtr unused = Handle;
                if (unused != IntPtr.Zero) TriggerAutoStartOnce();
            }
            else
            {
                Shown += delegate { TriggerAutoStartOnce(); };
            }
        }

        private void TriggerAutoStartOnce()
        {
            if (_startedOnce) return;
            _startedOnce = true;
            EnsureRuntimeAndStart();
        }

        protected override void SetVisibleCore(bool value)
        {
            if (!_allowInitialShow && value)
            {
                // Keep hidden on initial --tray launch without flashing the window.
                base.SetVisibleCore(false);
                if (!IsHandleCreated) CreateHandle();
                TriggerAutoStartOnce();
                return;
            }
            base.SetVisibleCore(value);
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == NativeMessages.ShowExistingWindow)
            {
                ShowFromTray();
                return;
            }
            base.WndProc(ref m);
        }

        private void OnFormHandleCreated(object sender, EventArgs e)
        {
            try
            {
                int pref = DWMWCP_ROUND;
                DwmSetWindowAttribute(Handle, DWMWA_WINDOW_CORNER_PREFERENCE, ref pref, sizeof(int));
            }
            catch
            {
                // Older Windows 10 — keeps crisp 1px border
            }

        }

        private void ApplyDarkScrollbar(object sender, EventArgs e)
        {
            try
            {
                Control c = sender as Control;
                if (c != null) SetWindowTheme(c.Handle, "DarkMode_Explorer", null);
            }
            catch
            {
                // Optional dark scrollbar theme (Windows 10 1809+)
            }
        }

        private static string StableNodePath()
        {
            return Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "VirtualGrandMA2",
                "node",
                "node.exe"
            );
        }

        // Keep node.exe at a fixed path so the Windows Firewall permission
        // survives app updates (build IDs change, node path does not).
        private static void EnsureStableNode(string buildDir)
        {
            string extracted = Path.Combine(buildDir, "node.exe");
            if (!File.Exists(extracted)) return;
            string stable = StableNodePath();
            bool needCopy = true;
            if (File.Exists(stable))
            {
                FileInfo a = new FileInfo(extracted);
                FileInfo b = new FileInfo(stable);
                needCopy = a.Length != b.Length || a.LastWriteTimeUtc != b.LastWriteTimeUtc;
            }
            if (needCopy)
            {
                Directory.CreateDirectory(Path.GetDirectoryName(stable));
                File.Copy(extracted, stable, true);
                File.SetLastWriteTimeUtc(stable, File.GetLastWriteTimeUtc(extracted));
            }
            try { File.Delete(extracted); } catch { }
        }

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                cp.ClassStyle |= 0x00020000; // CS_DROPSHADOW
                return cp;
            }
        }

        private void LoadBrandAssets()
        {
            try
            {
                Assembly asm = Assembly.GetExecutingAssembly();
                using (Stream s = asm.GetManifestResourceStream("Vma2App.ico"))
                {
                    if (s != null)
                    {
                        using (MemoryStream ms = new MemoryStream())
                        {
                            s.CopyTo(ms);
                            ms.Position = 0;
                            using (Icon raw = new Icon(ms, new Size(48, 48)))
                            {
                                _baseIcon = (Icon)raw.Clone();
                                _brandBitmap = raw.ToBitmap();
                            }
                        }
                    }
                }
            }
            catch
            {
                _baseIcon = null;
                _brandBitmap = null;
            }
        }

        private void AttachWindowDrag(Control control)
        {
            control.MouseDown += delegate(object s, MouseEventArgs e)
            {
                if (e.Button == MouseButtons.Left)
                {
                    ReleaseCapture();
                    SendMessage(Handle, WM_NCLBUTTONDOWN, HTCAPTION, 0);
                }
            };
        }

        private string ReadEmbeddedBuildId()
        {
            try
            {
                Assembly asm = Assembly.GetExecutingAssembly();
                using (Stream s = asm.GetManifestResourceStream("Vma2BuildId.txt"))
                {
                    if (s == null) return "default";
                    using (StreamReader sr = new StreamReader(s, Encoding.UTF8))
                    {
                        string id = sr.ReadToEnd().Trim();
                        return string.IsNullOrEmpty(id) ? "default" : id;
                    }
                }
            }
            catch
            {
                return "default";
            }
        }

        private string ReadEmbeddedVersion()
        {
            try
            {
                Assembly asm = Assembly.GetExecutingAssembly();
                using (Stream s = asm.GetManifestResourceStream("Vma2Version.txt"))
                {
                    if (s == null) return "v1.3.1";
                    using (StreamReader sr = new StreamReader(s, Encoding.UTF8))
                    {
                        string ver = sr.ReadToEnd().Trim();
                        return string.IsNullOrEmpty(ver) ? "v1.3.1" : ver;
                    }
                }
            }
            catch
            {
                return "v1.3.1";
            }
        }

        private void EnsureRuntimeAndStart()
        {
            if (File.Exists(_nodeExe) && File.Exists(_serverScript) && Directory.Exists(_distDir))
            {
                StartServer();
                return;
            }

            if (_preparingRuntime) return;
            _preparingRuntime = true;
            UpdateStatusUi();

            Assembly asm = Assembly.GetExecutingAssembly();
            Stream checkStream = asm.GetManifestResourceStream("Vma2Payload.zip");
            if (checkStream == null)
            {
                _preparingRuntime = false;
                AppendLog("[ERROR] Runtime payload not found inside MA2-Focus-Server.exe.");
                UpdateStatusUi();
                return;
            }
            checkStream.Dispose();

            string buildId = ReadEmbeddedBuildId();
            string cacheRoot = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "VirtualGrandMA2",
                "runtime"
            );
            string targetDir = Path.Combine(cacheRoot, buildId);
            string targetNode = StableNodePath();
            string targetServer = Path.Combine(targetDir, "server.cjs");
            string targetDist = Path.Combine(targetDir, "dist");

            _runtimeDir = targetDir;
            _nodeExe = targetNode;
            _serverScript = targetServer;
            _distDir = targetDist;

            if (File.Exists(targetNode) && File.Exists(targetServer) && Directory.Exists(targetDist))
            {
                _preparingRuntime = false;
                StartServer();
                return;
            }

            AppendLog("[SETUP] Extracting standalone runtime for first run...");
            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    if (Directory.Exists(cacheRoot))
                    {
                        foreach (string oldDir in Directory.GetDirectories(cacheRoot))
                        {
                            if (!string.Equals(oldDir, targetDir, StringComparison.OrdinalIgnoreCase))
                            {
                                try { Directory.Delete(oldDir, true); } catch { }
                            }
                        }
                    }

                    if (Directory.Exists(targetDir)) Directory.Delete(targetDir, true);
                    Directory.CreateDirectory(targetDir);
                    string tempZip = Path.Combine(cacheRoot, "payload_" + buildId + ".zip");
                    using (Stream resStream = Assembly.GetExecutingAssembly().GetManifestResourceStream("Vma2Payload.zip"))
                    using (FileStream fs = File.Create(tempZip))
                    {
                        resStream.CopyTo(fs);
                    }
                    try
                    {
                        ZipFile.ExtractToDirectory(tempZip, targetDir);
                    }
                    finally
                    {
                        try { if (File.Exists(tempZip)) File.Delete(tempZip); } catch { }
                    }
                    EnsureStableNode(targetDir);

                    SafeInvoke(delegate
                    {
                        _preparingRuntime = false;
                        AppendLog("[SETUP] Runtime ready.");
                        StartServer();
                    });
                }
                catch (Exception ex)
                {
                    SafeInvoke(delegate
                    {
                        _preparingRuntime = false;
                        AppendLog("[ERROR] Failed to extract runtime: " + ex.Message);
                        UpdateStatusUi();
                    });
                }
            });
        }

        private void InitializeUi()
        {
            Text = "MA2 Focus Server";
            Icon = _baseIcon != null ? _baseIcon : _iconAmber;
            FormBorderStyle = FormBorderStyle.None;
            BackColor = HubColors.Bg;
            ForeColor = HubColors.Text;
            Font = new Font("Segoe UI", 9F, FontStyle.Regular);
            AutoScaleMode = AutoScaleMode.None;
            ClientSize = new Size(740, 486);
            MinimumSize = new Size(740, 486);
            MaximumSize = new Size(740, 486);
            StartPosition = FormStartPosition.CenterScreen;
            DoubleBuffered = true;

            Paint += delegate(object s, PaintEventArgs e)
            {
                using (Pen borderPen = new Pen(HubColors.Border, 1))
                {
                    e.Graphics.DrawRectangle(borderPen, 0, 0, ClientSize.Width - 1, ClientSize.Height - 1);
                }
            };

            // ── Custom Titlebar (matches MA2 Hub shell-app) ──────────────────
            Panel titleBar = new Panel();
            titleBar.Location = new Point(1, 1);
            titleBar.Size = new Size(738, 34);
            titleBar.BackColor = HubColors.TitleBar;
            titleBar.Paint += delegate(object s, PaintEventArgs e)
            {
                using (Pen line = new Pen(HubColors.Divider, 1))
                {
                    e.Graphics.DrawLine(line, 0, titleBar.Height - 1, titleBar.Width, titleBar.Height - 1);
                }
            };
            AttachWindowDrag(titleBar);
            Controls.Add(titleBar);

            PictureBox miniIcon = new PictureBox();
            miniIcon.Location = new Point(12, 8);
            miniIcon.Size = new Size(18, 18);
            miniIcon.SizeMode = PictureBoxSizeMode.Zoom;
            miniIcon.BackColor = Color.Transparent;
            if (_brandBitmap != null) miniIcon.Image = _brandBitmap;
            AttachWindowDrag(miniIcon);
            titleBar.Controls.Add(miniIcon);

            Label winTitle = new Label();
            winTitle.Text = "MA2 Focus Server";
            winTitle.Font = new Font("Segoe UI", 8.5F, FontStyle.Regular);
            winTitle.ForeColor = HubColors.TextMuted;
            winTitle.Location = new Point(36, 9);
            winTitle.AutoSize = true;
            winTitle.BackColor = Color.Transparent;
            AttachWindowDrag(winTitle);
            titleBar.Controls.Add(winTitle);

            Label verTitle = new Label();
            verTitle.Text = _appVersion;
            verTitle.Font = new Font("Consolas", 7.5F, FontStyle.Regular);
            verTitle.ForeColor = HubColors.TextDim;
            verTitle.Location = new Point(winTitle.Left + winTitle.PreferredWidth + 6, 10);
            verTitle.AutoSize = true;
            verTitle.BackColor = Color.Transparent;
            AttachWindowDrag(verTitle);
            titleBar.Controls.Add(verTitle);

            HubTitleButton btnMin = new HubTitleButton();
            btnMin.Location = new Point(658, 0);
            btnMin.Size = new Size(40, 33);
            btnMin.IsCloseButton = false;
            btnMin.Click += delegate { HideToTray(); };
            titleBar.Controls.Add(btnMin);

            HubTitleButton btnClose = new HubTitleButton();
            btnClose.Location = new Point(698, 0);
            btnClose.Size = new Size(40, 33);
            btnClose.IsCloseButton = true;
            btnClose.Click += delegate { HideToTray(); };
            titleBar.Controls.Add(btnClose);

            // ── Hero Brand Header (matches MA2 Hub home-app) ─────────────────
            Panel heroLogoPanel = new Panel();
            heroLogoPanel.Location = new Point(16, 48);
            heroLogoPanel.Size = new Size(50, 50);
            heroLogoPanel.BackColor = Color.Transparent;
            heroLogoPanel.Paint += delegate(object s, PaintEventArgs e)
            {
                Graphics g = e.Graphics;
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                using (GraphicsPath gp = new GraphicsPath())
                {
                    gp.AddEllipse(2, 2, 46, 46);
                    using (PathGradientBrush pgb = new PathGradientBrush(gp))
                    {
                        pgb.CenterColor = HubDraw.WithAlpha(HubColors.Accent, 48);
                        pgb.SurroundColors = new Color[] { Color.Transparent };
                        g.FillPath(pgb, gp);
                    }
                }
                if (_brandBitmap != null)
                {
                    g.DrawImage(_brandBitmap, new Rectangle(5, 5, 40, 40));
                }
                else
                {
                    using (GraphicsPath box = HubDraw.RoundedRect(new Rectangle(6, 6, 38, 38), 10))
                    using (SolidBrush bg = new SolidBrush(HubColors.Surface))
                    using (Pen pen = new Pen(HubColors.Accent, 1.5f))
                    {
                        g.FillPath(bg, box);
                        g.DrawPath(pen, box);
                    }
                    using (Font f = new Font("Segoe UI", 10F, FontStyle.Bold))
                    using (SolidBrush tb = new SolidBrush(HubColors.Accent))
                    {
                        StringFormat sf = new StringFormat();
                        sf.Alignment = StringAlignment.Center;
                        sf.LineAlignment = StringAlignment.Center;
                        g.DrawString("MA2", f, tb, new RectangleF(6, 6, 38, 38), sf);
                    }
                }
            };
            Controls.Add(heroLogoPanel);

            Label brandMa2 = new Label();
            brandMa2.Text = "MA2";
            brandMa2.Font = new Font("Segoe UI", 17.5F, FontStyle.Bold);
            brandMa2.ForeColor = HubColors.TextBright;
            brandMa2.Location = new Point(70, 49);
            brandMa2.AutoSize = true;
            Controls.Add(brandMa2);

            Label brandSub = new Label();
            brandSub.Text = "Focus Server";
            brandSub.Font = new Font("Segoe UI", 17.5F, FontStyle.Bold);
            brandSub.ForeColor = HubColors.Accent;
            brandSub.Location = new Point(brandMa2.Left + brandMa2.PreferredWidth - 6, 49);
            brandSub.AutoSize = true;
            Controls.Add(brandSub);

            Label tagline = new Label();
            tagline.Text = "FOH Remote Server · Auto-sync & Art-Net for grandMA2 onPC";
            tagline.Font = new Font("Segoe UI", 8.5F, FontStyle.Regular);
            tagline.ForeColor = HubColors.TextMuted;
            tagline.Location = new Point(73, 81);
            tagline.AutoSize = true;
            Controls.Add(tagline);

            _updateBtn = new HubButton();
            _updateBtn.Text = "Update";
            _updateBtn.Font = new Font("Segoe UI", 8F, FontStyle.Bold);
            _updateBtn.CornerRadius = 6;
            _updateBtn.ButtonStyle = HubButtonStyle.PrimaryYellow;
            _updateBtn.Location = new Point(432, 56);
            _updateBtn.Size = new Size(108, 26);
            _updateBtn.Visible = false;
            _updateBtn.Click += delegate
            {
                if (_availableUpdate != null) ShowUpdateDialog(_availableUpdate);
            };
            Controls.Add(_updateBtn);

            _portBadge = new HubStatusPill();
            _portBadge.Text = "PORT " + _serverPort;
            _portBadge.ShowDot = false;
            _portBadge.AccentColor = HubColors.TextMuted;
            _portBadge.Location = new Point(548, 56);
            _portBadge.Size = new Size(86, 26);
            Controls.Add(_portBadge);

            _settingsBtn = new HubButton();
            _settingsBtn.Text = "Settings";
            _settingsBtn.Font = new Font("Segoe UI", 8F, FontStyle.Bold);
            _settingsBtn.CornerRadius = 6;
            _settingsBtn.ButtonStyle = HubButtonStyle.GhostOutline;
            _settingsBtn.Location = new Point(642, 56);
            _settingsBtn.Size = new Size(78, 26);
            _settingsBtn.Click += delegate { ShowSettingsDialog(); };
            Controls.Add(_settingsBtn);

            // ── Left Column: REMOTE ACCESS (Always-visible QR + URL) ─────────
            HubSectionHeader accessHeader = new HubSectionHeader();
            accessHeader.Text = "REMOTE ACCESS";
            accessHeader.Location = new Point(20, 108);
            accessHeader.Size = new Size(254, 18);
            Controls.Add(accessHeader);

            RoundedCardPanel accessCard = new RoundedCardPanel();
            accessCard.Location = new Point(20, 130);
            accessCard.Size = new Size(254, 300);
            Controls.Add(accessCard);

            RoundedCardPanel qrFrame = new RoundedCardPanel();
            qrFrame.CornerRadius = 10;
            qrFrame.FillColor = Color.White;
            qrFrame.BorderColor = HubColors.Border;
            qrFrame.Location = new Point(37, 16);
            qrFrame.Size = new Size(180, 180);
            qrFrame.Cursor = Cursors.Hand;
            qrFrame.Click += delegate { ShowQrDialog(); };
            accessCard.Controls.Add(qrFrame);

            _inlineQrBox = new PictureBox();
            _inlineQrBox.SizeMode = PictureBoxSizeMode.Zoom;
            _inlineQrBox.BackColor = Color.White;
            _inlineQrBox.Location = new Point(6, 6);
            _inlineQrBox.Size = new Size(168, 168);
            _inlineQrBox.Cursor = Cursors.Hand;
            _inlineQrBox.Click += delegate { ShowQrDialog(); };
            qrFrame.Controls.Add(_inlineQrBox);

            RoundedCardPanel urlWell = new RoundedCardPanel();
            urlWell.CornerRadius = 8;
            urlWell.FillColor = HubColors.InputBg;
            urlWell.BorderColor = Color.FromArgb(62, 62, 66);
            urlWell.Location = new Point(14, 208);
            urlWell.Size = new Size(226, 36);
            accessCard.Controls.Add(urlWell);

            _urlValueLabel = new Label();
            _urlValueLabel.Text = _primaryLanUrl;
            _urlValueLabel.Font = new Font("Consolas", 9.25F, FontStyle.Bold);
            _urlValueLabel.ForeColor = HubColors.AccentSoftText;
            _urlValueLabel.Location = new Point(10, 9);
            _urlValueLabel.Size = new Size(182, 19);
            _urlValueLabel.Cursor = Cursors.Hand;
            _urlValueLabel.AutoEllipsis = true;
            _urlValueLabel.Click += delegate { CopyPrimaryUrl(); };
            urlWell.Controls.Add(_urlValueLabel);

            Label adapterDropBtn = new Label();
            adapterDropBtn.Text = "▾";
            adapterDropBtn.Font = new Font("Segoe UI", 10F, FontStyle.Bold);
            adapterDropBtn.ForeColor = HubColors.TextMuted;
            adapterDropBtn.TextAlign = ContentAlignment.MiddleCenter;
            adapterDropBtn.Location = new Point(194, 4);
            adapterDropBtn.Size = new Size(26, 28);
            adapterDropBtn.Cursor = Cursors.Hand;
            adapterDropBtn.Click += delegate { ShowAdapterPickerMenu(urlWell); };
            urlWell.Controls.Add(adapterDropBtn);

            _qrBtn = new HubButton();
            _qrBtn.Text = "Enlarge";
            _qrBtn.Visible = false;
            _qrBtn.Click += delegate { ShowQrDialog(); };

            _copyBtn = new HubButton();
            _copyBtn.Text = "Copy URL";
            _copyBtn.ButtonStyle = HubButtonStyle.GhostOutline;
            _copyBtn.Location = new Point(14, 254);
            _copyBtn.Size = new Size(109, 34);
            _copyBtn.Click += delegate { CopyPrimaryUrl(); };
            accessCard.Controls.Add(_copyBtn);

            _openBtn = new HubButton();
            _openBtn.Text = "Open Web";
            _openBtn.ButtonStyle = HubButtonStyle.PrimaryYellow;
            _openBtn.Location = new Point(131, 254);
            _openBtn.Size = new Size(109, 34);
            _openBtn.Click += delegate { OpenBrowser(); };
            accessCard.Controls.Add(_openBtn);

            // ── Right Column: STATUS (2×2 Grid) + Spacious LIVE LOG ──────────
            HubSectionHeader connHeader = new HubSectionHeader();
            connHeader.Text = "STATUS";
            connHeader.Location = new Point(288, 108);
            connHeader.Size = new Size(432, 18);
            Controls.Add(connHeader);

            // Card 1: Web Server (HTTP host side)
            RoundedCardPanel serverCard = new RoundedCardPanel();
            serverCard.Location = new Point(288, 130);
            serverCard.Size = new Size(210, 82);
            Controls.Add(serverCard);

            Label serverCardTitle = new Label();
            serverCardTitle.Text = "Web Server";
            serverCardTitle.Font = new Font("Segoe UI", 9F, FontStyle.Bold);
            serverCardTitle.ForeColor = HubColors.TextBright;
            serverCardTitle.Location = new Point(12, 11);
            serverCardTitle.AutoSize = true;
            serverCard.Controls.Add(serverCardTitle);

            _serverPill = new HubStatusPill();
            _serverPill.Text = "STOPPED";
            _serverPill.AccentColor = HubColors.Danger;
            _serverPill.Location = new Point(120, 10);
            _serverPill.Size = new Size(78, 22);
            serverCard.Controls.Add(_serverPill);

            _serverDetailLabel = new Label();
            _serverDetailLabel.Text = "LAN · 0.0.0.0:3000";
            _serverDetailLabel.Font = new Font("Consolas", 7.75F, FontStyle.Regular);
            _serverDetailLabel.ForeColor = HubColors.TextMuted;
            _serverDetailLabel.Location = new Point(12, 47);
            _serverDetailLabel.Size = new Size(112, 18);
            _serverDetailLabel.AutoEllipsis = true;
            serverCard.Controls.Add(_serverDetailLabel);

            _lanSwitch = new HubToggleSwitch();
            _lanSwitch.Text = "LAN";
            _lanSwitch.Checked = _lanMode;
            _lanSwitch.Location = new Point(126, 43);
            _lanSwitch.Size = new Size(72, 26);
            _lanSwitch.CheckedChanged += delegate
            {
                _lanMode = _lanSwitch.Checked;
                SaveConfig();
                RefreshPrimaryUrl();
                UpdateServerDetailText();
                AppendLog("[CONFIG] Bind mode set to " + (_lanMode ? ("Network (" + GetEffectiveBindHost() + ")") : "Local (127.0.0.1)") + ". Click Restart to apply.");
            };
            serverCard.Controls.Add(_lanSwitch);

            // Card 2: grandMA2 Telnet (console link + active showfile summary)
            RoundedCardPanel telnetCard = new RoundedCardPanel();
            telnetCard.Location = new Point(510, 130);
            telnetCard.Size = new Size(210, 82);
            Controls.Add(telnetCard);

            Label telnetCardTitle = new Label();
            telnetCardTitle.Text = "grandMA2";
            telnetCardTitle.Font = new Font("Segoe UI", 9F, FontStyle.Bold);
            telnetCardTitle.ForeColor = HubColors.TextBright;
            telnetCardTitle.Location = new Point(12, 11);
            telnetCardTitle.AutoSize = true;
            telnetCard.Controls.Add(telnetCardTitle);

            _telnetPill = new HubStatusPill();
            _telnetPill.Text = "OFFLINE";
            _telnetPill.AccentColor = HubColors.Danger;
            _telnetPill.Location = new Point(106, 10);
            _telnetPill.Size = new Size(92, 22);
            telnetCard.Controls.Add(_telnetPill);

            _telnetDetailLabel = new Label();
            _telnetDetailLabel.Text = "Server stopped";
            _telnetDetailLabel.Font = new Font("Consolas", 7.75F, FontStyle.Regular);
            _telnetDetailLabel.ForeColor = HubColors.TextMuted;
            _telnetDetailLabel.Location = new Point(12, 39);
            _telnetDetailLabel.Size = new Size(186, 17);
            _telnetDetailLabel.AutoEllipsis = true;
            telnetCard.Controls.Add(_telnetDetailLabel);

            _showfileDetailLabel = new Label();
            _showfileDetailLabel.Text = "Showfile: —";
            _showfileDetailLabel.Font = new Font("Consolas", 7.5F, FontStyle.Regular);
            _showfileDetailLabel.ForeColor = HubColors.TextDim;
            _showfileDetailLabel.Location = new Point(12, 57);
            _showfileDetailLabel.Size = new Size(186, 17);
            _showfileDetailLabel.AutoEllipsis = true;
            telnetCard.Controls.Add(_showfileDetailLabel);

            // Card 3: Active Clients
            RoundedCardPanel clientsCard = new RoundedCardPanel();
            clientsCard.Location = new Point(288, 222);
            clientsCard.Size = new Size(210, 62);
            Controls.Add(clientsCard);

            Label clientsCardTitle = new Label();
            clientsCardTitle.Text = "Clients";
            clientsCardTitle.Font = new Font("Segoe UI", 9F, FontStyle.Bold);
            clientsCardTitle.ForeColor = HubColors.TextBright;
            clientsCardTitle.Location = new Point(12, 10);
            clientsCardTitle.AutoSize = true;
            clientsCard.Controls.Add(clientsCardTitle);

            _clientsPill = new HubStatusPill();
            _clientsPill.Text = "0 IDLE";
            _clientsPill.AccentColor = HubColors.TextMuted;
            _clientsPill.Location = new Point(120, 9);
            _clientsPill.Size = new Size(78, 22);
            clientsCard.Controls.Add(_clientsPill);

            _clientsDetailLabel = new Label();
            _clientsDetailLabel.Text = "No remote sessions";
            _clientsDetailLabel.Font = new Font("Consolas", 7.75F, FontStyle.Regular);
            _clientsDetailLabel.ForeColor = HubColors.TextMuted;
            _clientsDetailLabel.Location = new Point(12, 37);
            _clientsDetailLabel.Size = new Size(186, 17);
            _clientsDetailLabel.AutoEllipsis = true;
            clientsCard.Controls.Add(_clientsDetailLabel);

            // Card 4: Art-Net DMX Listener
            RoundedCardPanel artnetCard = new RoundedCardPanel();
            artnetCard.Location = new Point(510, 222);
            artnetCard.Size = new Size(210, 62);
            Controls.Add(artnetCard);

            Label artnetCardTitle = new Label();
            artnetCardTitle.Text = "Art-Net";
            artnetCardTitle.Font = new Font("Segoe UI", 9F, FontStyle.Bold);
            artnetCardTitle.ForeColor = HubColors.TextBright;
            artnetCardTitle.Location = new Point(12, 10);
            artnetCardTitle.AutoSize = true;
            artnetCard.Controls.Add(artnetCardTitle);

            _artnetPill = new HubStatusPill();
            _artnetPill.Text = "OFFLINE";
            _artnetPill.AccentColor = HubColors.Danger;
            _artnetPill.Location = new Point(106, 9);
            _artnetPill.Size = new Size(92, 22);
            artnetCard.Controls.Add(_artnetPill);

            _artnetDetailLabel = new Label();
            _artnetDetailLabel.Text = "UDP 6454 · Stopped";
            _artnetDetailLabel.Font = new Font("Consolas", 7.75F, FontStyle.Regular);
            _artnetDetailLabel.ForeColor = HubColors.TextMuted;
            _artnetDetailLabel.Location = new Point(12, 37);
            _artnetDetailLabel.Size = new Size(186, 17);
            _artnetDetailLabel.AutoEllipsis = true;
            artnetCard.Controls.Add(_artnetDetailLabel);

            // ── Section: LIVE LOG (spacious right panel) ─────────────────────
            HubSectionHeader logHeader = new HubSectionHeader();
            logHeader.Text = "LIVE LOG";
            logHeader.Location = new Point(288, 296);
            logHeader.Size = new Size(364, 18);
            Controls.Add(logHeader);

            _clearBtn = new HubButton();
            _clearBtn.Text = "Clear";
            _clearBtn.Font = new Font("Segoe UI", 7.5F, FontStyle.Bold);
            _clearBtn.CornerRadius = 6;
            _clearBtn.ButtonStyle = HubButtonStyle.GhostOutline;
            _clearBtn.Location = new Point(660, 293);
            _clearBtn.Size = new Size(60, 22);
            _clearBtn.Click += delegate
            {
                _logLines.Clear();
                _logBox.Clear();
            };
            Controls.Add(_clearBtn);

            RoundedCardPanel logCard = new RoundedCardPanel();
            logCard.CornerRadius = 10;
            logCard.FillColor = HubColors.InputBg;
            logCard.BorderColor = HubColors.Border;
            logCard.Location = new Point(288, 318);
            logCard.Size = new Size(432, 112);
            Controls.Add(logCard);

            _logBox = new TextBox();
            _logBox.Multiline = true;
            _logBox.ReadOnly = true;
            _logBox.ScrollBars = ScrollBars.Vertical;
            _logBox.BackColor = HubColors.InputBg;
            _logBox.ForeColor = Color.FromArgb(212, 212, 216);
            _logBox.Font = new Font("Consolas", 8F, FontStyle.Regular);
            _logBox.BorderStyle = BorderStyle.None;
            _logBox.Location = new Point(10, 8);
            _logBox.Size = new Size(412, 96);
            _logBox.HandleCreated += ApplyDarkScrollbar;
            logCard.Controls.Add(_logBox);

            // ── Footer Action Bar ────────────────────────────────────────────
            _toggleBtn = new HubButton();
            _toggleBtn.Text = "Start Server";
            _toggleBtn.ButtonStyle = HubButtonStyle.PrimaryYellow;
            _toggleBtn.Location = new Point(20, 442);
            _toggleBtn.Size = new Size(116, 32);
            _toggleBtn.Click += delegate
            {
                if (_serverRunning) StopServer();
                else EnsureRuntimeAndStart();
            };
            Controls.Add(_toggleBtn);

            _restartBtn = new HubButton();
            _restartBtn.Text = "Restart";
            _restartBtn.ButtonStyle = HubButtonStyle.GhostOutline;
            _restartBtn.Location = new Point(144, 442);
            _restartBtn.Size = new Size(88, 32);
            _restartBtn.Click += delegate { RestartServer(); };
            Controls.Add(_restartBtn);

            _resyncBtn = new HubButton();
            _resyncBtn.Text = "Re-sync";
            _resyncBtn.ButtonStyle = HubButtonStyle.GhostOutline;
            _resyncBtn.Location = new Point(240, 442);
            _resyncBtn.Size = new Size(88, 32);
            _resyncBtn.Click += delegate { TriggerForceSync(); };
            Controls.Add(_resyncBtn);

            _hideBtn = new HubButton();
            _hideBtn.Text = "Hide to Tray";
            _hideBtn.ButtonStyle = HubButtonStyle.GhostOutline;
            _hideBtn.Location = new Point(336, 442);
            _hideBtn.Size = new Size(106, 32);
            _hideBtn.Click += delegate { HideToTray(); };
            Controls.Add(_hideBtn);

            Label footerCopy = new Label();
            footerCopy.Text = "© 2026 zokuse";
            footerCopy.Font = new Font("Segoe UI", 8.25F, FontStyle.Regular);
            footerCopy.ForeColor = HubColors.FooterDim;
            footerCopy.Location = new Point(580, 450);
            footerCopy.Size = new Size(140, 18);
            footerCopy.TextAlign = ContentAlignment.MiddleRight;
            Controls.Add(footerCopy);
        }

        private string GetEffectiveBindHost()
        {
            if (!_lanMode) return "127.0.0.1";
            if (_bindAdapterOnly && !string.IsNullOrEmpty(_selectedAdapterIp))
            {
                List<AdapterOption> adapters = GetActiveIpv4Adapters();
                foreach (AdapterOption opt in adapters)
                {
                    if (opt.Ip == _selectedAdapterIp) return opt.Ip;
                }
            }
            return "0.0.0.0";
        }

        private string GetControlBaseUrl()
        {
            string bindHost = GetEffectiveBindHost();
            if (bindHost == "0.0.0.0" || bindHost == "127.0.0.1")
            {
                return string.Format("http://127.0.0.1:{0}", _serverPort);
            }
            return string.Format("http://{0}:{1}", bindHost, _serverPort);
        }

        private void UpdateServerDetailText()
        {
            if (_portBadge != null)
            {
                _portBadge.Text = "PORT " + _serverPort;
            }
            if (_serverDetailLabel != null)
            {
                string bindHost = GetEffectiveBindHost();
                string modeTag = !_lanMode ? "Local" : (_bindAdapterOnly && bindHost != "0.0.0.0" ? "Locked" : "LAN");
                _serverDetailLabel.Text = string.Format("{0} · {1}:{2}", modeTag, bindHost, _serverPort);
            }
        }

        private void InitializeTray()
        {
            _trayMenu = new ContextMenuStrip();
            _trayMenu.Renderer = new HubDarkMenuRenderer();
            _trayMenu.ShowImageMargin = false;
            _trayMenu.Padding = new Padding(2, 4, 2, 4);
            _trayMenu.BackColor = HubColors.Surface;
            _trayMenu.ForeColor = HubColors.Text;
            _trayMenu.Font = new Font("Segoe UI", 8.75F, FontStyle.Regular);

            _menuStatusHeader = new ToolStripMenuItem("MA2 Focus Server · Stopped");
            _menuStatusHeader.Enabled = false;
            _menuStatusHeader.Padding = new Padding(28, 5, 16, 5);
            _menuStatusHeader.Font = new Font(_trayMenu.Font, FontStyle.Bold);
            _menuStatusHeader.Tag = HubColors.Danger;
            _trayMenu.Items.Add(_menuStatusHeader);

            _trayMenu.Items.Add(new ToolStripSeparator());

            _menuShowHide = new ToolStripMenuItem("Show Control Window");
            _menuShowHide.Font = new Font(_trayMenu.Font, FontStyle.Bold);
            _menuShowHide.Click += delegate
            {
                if (IsWindowVisibleAndActive()) HideToTray();
                else ShowFromTray();
            };
            _trayMenu.Items.Add(_menuShowHide);

            _menuOpenBrowser = new ToolStripMenuItem("Open Console in Browser");
            _menuOpenBrowser.Click += delegate { OpenBrowser(); };
            _trayMenu.Items.Add(_menuOpenBrowser);

            _menuCopyUrl = new ToolStripMenuItem("Copy Network URL");
            _menuCopyUrl.Click += delegate { CopyPrimaryUrl(); };
            _trayMenu.Items.Add(_menuCopyUrl);

            _trayMenu.Items.Add(new ToolStripSeparator());

            _menuRestartServer = new ToolStripMenuItem("Restart Server");
            _menuRestartServer.Click += delegate { RestartServer(); };
            _trayMenu.Items.Add(_menuRestartServer);

            _menuToggleServer = new ToolStripMenuItem("Stop Server");
            _menuToggleServer.Click += delegate
            {
                if (_serverRunning) StopServer();
                else EnsureRuntimeAndStart();
            };
            _trayMenu.Items.Add(_menuToggleServer);

            _menuCheckUpdates = new ToolStripMenuItem("Check for Updates...");
            _menuCheckUpdates.Click += delegate
            {
                if (_availableUpdate != null)
                {
                    ShowFromTray();
                    ShowUpdateDialog(_availableUpdate);
                }
                else
                {
                    CheckForUpdatesAsync(true, delegate(UpdateInfo info, string err)
                    {
                        SafeInvoke(delegate
                        {
                            ShowFromTray();
                            if (info != null)
                            {
                                ShowUpdateDialog(info);
                            }
                            else if (!string.IsNullOrEmpty(err))
                            {
                                MessageBox.Show(this, err, "MA2 Focus Server Update", MessageBoxButtons.OK, MessageBoxIcon.Information);
                            }
                            else
                            {
                                MessageBox.Show(this, "You're already on the latest version (" + _appVersion + ").", "MA2 Focus Server Update", MessageBoxButtons.OK, MessageBoxIcon.Information);
                            }
                        });
                    });
                }
            };
            _trayMenu.Items.Add(_menuCheckUpdates);

            _trayMenu.Items.Add(new ToolStripSeparator());

            ToolStripMenuItem exitItem = new ToolStripMenuItem("Exit");
            exitItem.Click += delegate { ExitApp(); };
            _trayMenu.Items.Add(exitItem);

            _trayMenu.Opening += delegate { SyncTrayMenuState(); };

            _trayIcon = new NotifyIcon();
            _trayIcon.Icon = _iconAmber;
            _currentTrayIcon = _iconAmber;
            _trayIcon.Text = "MA2 Focus Server";
            _currentTrayTooltip = _trayIcon.Text;
            _trayIcon.ContextMenuStrip = _trayMenu;
            _trayIcon.Visible = true;
            _trayIcon.MouseClick += OnTrayMouseClick;
            _trayIcon.BalloonTipClicked += delegate { ShowFromTray(); };
        }

        private bool IsWindowVisibleAndActive()
        {
            return Visible && WindowState != FormWindowState.Minimized;
        }

        private void OnTrayMouseClick(object sender, MouseEventArgs e)
        {
            if (e.Button != MouseButtons.Left) return;

            if (IsWindowVisibleAndActive())
            {
                if ((DateTime.UtcNow - _lastShownUtc).TotalMilliseconds < 300) return;
                HideToTray();
            }
            else
            {
                ShowFromTray();
            }
        }

        private void SyncTrayMenuState()
        {
            RefreshPrimaryUrl();

            if (_menuStatusHeader != null)
            {
                if (_preparingRuntime)
                {
                    _menuStatusHeader.Text = "Preparing runtime...";
                    _menuStatusHeader.Tag = HubColors.Warning;
                }
                else if (!_serverRunning)
                {
                    _menuStatusHeader.Text = "Server Stopped";
                    _menuStatusHeader.Tag = HubColors.Danger;
                }
                else if (_telnetConnected)
                {
                    string hostText = string.IsNullOrEmpty(_telnetHost) ? "127.0.0.1" : _telnetHost;
                    _menuStatusHeader.Text = string.Format("MA2 OK · {0} · {1} {2}", hostText, _clientCount, _clientCount == 1 ? "client" : "clients");
                    _menuStatusHeader.Tag = HubColors.Success;
                }
                else if (_telnetState == "reconnecting" || _telnetState == "connecting")
                {
                    _menuStatusHeader.Text = string.Format("Server ON · MA2 connecting ({0} {1})", _clientCount, _clientCount == 1 ? "client" : "clients");
                    _menuStatusHeader.Tag = HubColors.Warning;
                }
                else
                {
                    _menuStatusHeader.Text = string.Format("Server ON · MA2 retrying ({0} {1})", _clientCount, _clientCount == 1 ? "client" : "clients");
                    _menuStatusHeader.Tag = HubColors.Warning;
                }
            }

            if (_menuShowHide != null)
            {
                _menuShowHide.Text = IsWindowVisibleAndActive() ? "Hide to Tray" : "Show Control Window";
            }
            if (_menuOpenBrowser != null)
            {
                _menuOpenBrowser.Enabled = _serverRunning && !_preparingRuntime;
            }
            if (_menuCopyUrl != null)
            {
                string shortUrl = _primaryLanUrl.Replace("http://", "");
                _menuCopyUrl.Text = (_lanMode ? "Copy Network URL (" : "Copy Local URL (") + shortUrl + ")";
                _menuCopyUrl.Enabled = _serverRunning && !_preparingRuntime;
            }
            if (_menuRestartServer != null)
            {
                _menuRestartServer.Enabled = !_preparingRuntime;
            }
            if (_menuToggleServer != null)
            {
                _menuToggleServer.Enabled = !_preparingRuntime;
                _menuToggleServer.Text = _preparingRuntime
                    ? "Preparing..."
                    : (_serverRunning ? "Stop Server" : "Start Server");
            }
            if (_menuCheckUpdates != null)
            {
                _menuCheckUpdates.Text = _availableUpdate != null
                    ? ("Update Available (" + _availableUpdate.VersionText + ")...")
                    : (_checkingUpdates ? "Checking for Updates..." : "Check for Updates...");
                _menuCheckUpdates.Enabled = !_checkingUpdates;
            }
        }

        private Icon CreateStatusIcon(Color dotColor)
        {
            Bitmap bmp = new Bitmap(32, 32);
            using (Graphics g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.Clear(Color.Transparent);

                if (_brandBitmap != null)
                {
                    g.DrawImage(_brandBitmap, new Rectangle(0, 0, 30, 30));
                }
                else
                {
                    using (GraphicsPath path = HubDraw.RoundedRect(new Rectangle(2, 2, 28, 28), 6))
                    {
                        using (SolidBrush bg = new SolidBrush(HubColors.Bg))
                        {
                            g.FillPath(bg, path);
                        }
                        using (Pen border = new Pen(HubColors.Accent, 2f))
                        {
                            g.DrawPath(border, path);
                        }
                    }
                    using (Font f = new Font("Segoe UI", 8.25F, FontStyle.Bold, GraphicsUnit.Point))
                    using (SolidBrush tb = new SolidBrush(HubColors.Accent))
                    {
                        StringFormat sf = new StringFormat();
                        sf.Alignment = StringAlignment.Center;
                        sf.LineAlignment = StringAlignment.Center;
                        g.DrawString("MA2", f, tb, new RectangleF(1, 2, 30, 26), sf);
                    }
                }

                using (SolidBrush db = new SolidBrush(dotColor))
                {
                    g.FillEllipse(db, 19, 19, 11, 11);
                }
                using (Pen dp = new Pen(HubColors.Bg, 2f))
                {
                    g.DrawEllipse(dp, 19, 19, 11, 11);
                }
            }
            IntPtr hIcon = bmp.GetHicon();
            Icon cloned = (Icon)Icon.FromHandle(hIcon).Clone();
            DestroyIcon(hIcon);
            bmp.Dispose();
            return cloned;
        }

        private List<AdapterOption> GetActiveIpv4Adapters()
        {
            List<AdapterOption> list = new List<AdapterOption>();
            try
            {
                foreach (NetworkInterface ni in NetworkInterface.GetAllNetworkInterfaces())
                {
                    if (ni.OperationalStatus != OperationalStatus.Up) continue;
                    if (ni.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
                    IPInterfaceProperties props = ni.GetIPProperties();
                    bool hasGateway = false;
                    foreach (GatewayIPAddressInformation gw in props.GatewayAddresses)
                    {
                        if (gw.Address.AddressFamily == AddressFamily.InterNetwork && !gw.Address.Equals(IPAddress.Any))
                        {
                            hasGateway = true;
                            break;
                        }
                    }
                    foreach (UnicastIPAddressInformation ip in props.UnicastAddresses)
                    {
                        if (ip.Address.AddressFamily != AddressFamily.InterNetwork || IPAddress.IsLoopback(ip.Address)) continue;
                        byte[] b = ip.Address.GetAddressBytes();
                        if (b[0] == 169 && b[1] == 254) continue; // APIPA link-local, unreachable

                        // Prioritize lighting networks (grandMA2 / MA-Net / Art-Net 2.x.x.x)
                        // above home/internet Wi-Fi routers with a default gateway.
                        bool isMaNet = b[0] == 2;
                        int score = 10;
                        if (isMaNet) score = 100;
                        else if (b[0] == 10) score = 30;
                        else if (b[0] == 192 && b[1] == 168) score = 20;
                        else if (b[0] == 172 && b[1] >= 16 && b[1] <= 31) score = 20;
                        if (hasGateway) score += 5;

                        list.Add(new AdapterOption
                        {
                            Ip = ip.Address.ToString(),
                            InterfaceName = ni.Name,
                            IsLightingNet = isMaNet,
                            Score = score
                        });
                    }
                }
            }
            catch
            {
                // ignore interface enumeration errors
            }
            list.Sort(delegate(AdapterOption a, AdapterOption b)
            {
                return b.Score.CompareTo(a.Score);
            });
            return list;
        }

        private string DetectPrimaryLanUrl()
        {
            if (!_lanMode)
            {
                return string.Format("http://127.0.0.1:{0}", _serverPort);
            }

            List<AdapterOption> adapters = GetActiveIpv4Adapters();
            if (!string.IsNullOrEmpty(_selectedAdapterIp))
            {
                foreach (AdapterOption opt in adapters)
                {
                    if (opt.Ip == _selectedAdapterIp)
                    {
                        return string.Format("http://{0}:{1}", opt.Ip, _serverPort);
                    }
                }
            }
            if (adapters.Count > 0)
            {
                return string.Format("http://{0}:{1}", adapters[0].Ip, _serverPort);
            }
            return string.Format("http://127.0.0.1:{0}", _serverPort);
        }

        private void ShowAdapterPickerMenu(Control anchor)
        {
            if (!_lanMode)
            {
                AppendLog("[INFO] Switch Network mode ON to select an adapter.");
                return;
            }
            List<AdapterOption> adapters = GetActiveIpv4Adapters();
            ContextMenuStrip menu = new ContextMenuStrip();
            menu.Renderer = new HubDarkMenuRenderer();
            menu.ShowImageMargin = false;
            menu.Padding = new Padding(2, 4, 2, 4);
            menu.BackColor = HubColors.Surface;
            menu.ForeColor = HubColors.Text;
            menu.Font = new Font("Segoe UI", 8.5F, FontStyle.Regular);

            ToolStripMenuItem header = new ToolStripMenuItem("Select Network Adapter");
            header.Enabled = false;
            menu.Items.Add(header);
            menu.Items.Add(new ToolStripSeparator());

            if (adapters.Count == 0)
            {
                ToolStripMenuItem none = new ToolStripMenuItem("No active network adapters found");
                none.Enabled = false;
                menu.Items.Add(none);
            }
            else
            {
                string currentUrl = _primaryLanUrl;
                foreach (AdapterOption opt in adapters)
                {
                    string ip = opt.Ip;
                    string url = string.Format("http://{0}:{1}", ip, _serverPort);
                    string tag = opt.IsLightingNet ? " [MA-Net / Art-Net]" : "";
                    string prefix = (url == currentUrl) ? "● " : "   ";
                    ToolStripMenuItem item = new ToolStripMenuItem(
                        prefix + ip + ":" + _serverPort + "  (" + opt.InterfaceName + ")" + tag
                    );
                    item.Click += delegate
                    {
                        _selectedAdapterIp = ip;
                        SaveConfig();
                        RefreshPrimaryUrl();
                        UpdateServerDetailText();
                        AppendLog(
                            "[NETWORK] Primary URL set to " + _primaryLanUrl + " (" + opt.InterfaceName + ")." +
                            (_bindAdapterOnly ? " Click Restart to bind strictly to " + ip + "." : "")
                        );
                    };
                    menu.Items.Add(item);
                }

                menu.Items.Add(new ToolStripSeparator());
                ToolStripMenuItem lockOnly = new ToolStripMenuItem(
                    (_bindAdapterOnly ? "☑ " : "☐ ") + "Bind ONLY to selected adapter (block other Wi-Fi)"
                );
                lockOnly.Click += delegate
                {
                    _bindAdapterOnly = !_bindAdapterOnly;
                    if (_bindAdapterOnly && string.IsNullOrEmpty(_selectedAdapterIp))
                    {
                        _selectedAdapterIp = adapters[0].Ip;
                    }
                    SaveConfig();
                    UpdateServerDetailText();
                    AppendLog(
                        _bindAdapterOnly
                            ? ("[CONFIG] Locked bind to adapter " + _selectedAdapterIp + ". Click Restart to apply.")
                            : "[CONFIG] Bind restored to all adapters (0.0.0.0). Click Restart to apply."
                    );
                };
                menu.Items.Add(lockOnly);
            }

            menu.Closed += delegate
            {
                BeginInvoke((MethodInvoker)delegate { menu.Dispose(); });
            };
            menu.Show(anchor, new Point(0, anchor.Height + 2));
        }

        private void RefreshPrimaryUrl()
        {
            _primaryLanUrl = DetectPrimaryLanUrl();
            if (_urlValueLabel != null)
            {
                _urlValueLabel.Text = _primaryLanUrl;
            }
            if (_inlineQrBox != null && !string.Equals(_inlineQrUrl, _primaryLanUrl, StringComparison.Ordinal))
            {
                try
                {
                    Bitmap nextBmp = QrEncoder.RenderBitmap(_primaryLanUrl, 6, 3);
                    Bitmap oldBmp = _inlineQrBitmap;
                    _inlineQrBitmap = nextBmp;
                    _inlineQrBox.Image = nextBmp;
                    _inlineQrUrl = _primaryLanUrl;
                    if (oldBmp != null) oldBmp.Dispose();
                }
                catch
                {
                    // keep previous QR if generation fails
                }
            }
        }

        private void StartServer()
        {
            lock (_procLock)
            {
                if (_serverProcess != null && !_serverProcess.HasExited) return;

                if (!File.Exists(_nodeExe) || !File.Exists(_serverScript))
                {
                    AppendLog("[ERROR] Runtime is not ready yet. Retrying setup...");
                    UpdateStatusUi();
                    return;
                }

                try
                {
                    string bindHost = GetEffectiveBindHost();
                    ProcessStartInfo psi = new ProcessStartInfo();
                    psi.FileName = _nodeExe;
                    psi.Arguments = "\"" + _serverScript + "\"";
                    psi.WorkingDirectory = _runtimeDir;
                    psi.UseShellExecute = false;
                    psi.CreateNoWindow = true;
                    psi.RedirectStandardOutput = true;
                    psi.RedirectStandardError = true;
                    psi.RedirectStandardInput = true;
                    psi.StandardOutputEncoding = Encoding.UTF8;
                    psi.StandardErrorEncoding = Encoding.UTF8;
                    psi.EnvironmentVariables["HOST"] = bindHost;
                    psi.EnvironmentVariables["PORT"] = _serverPort.ToString();
                    psi.EnvironmentVariables["VMA2_DIST_DIR"] = _distDir;
                    psi.EnvironmentVariables["VMA2_WATCH_STDIN"] = "1";
                    psi.EnvironmentVariables["VMA2_AUTO_CONNECT"] = "1";
                    psi.EnvironmentVariables["VMA2_MA2_HOST"] = _ma2Host;
                    psi.EnvironmentVariables["VMA2_MA2_PORT"] = _ma2Port.ToString();
                    psi.EnvironmentVariables["VMA2_MA2_USER"] = _ma2User;
                    psi.EnvironmentVariables["VMA2_MA2_PASS"] = _ma2Pass;

                    Process proc = new Process();
                    proc.StartInfo = psi;
                    proc.EnableRaisingEvents = true;
                    proc.OutputDataReceived += delegate(object s, DataReceivedEventArgs e)
                    {
                        if (!string.IsNullOrEmpty(e.Data)) AppendLog(e.Data);
                    };
                    proc.ErrorDataReceived += delegate(object s, DataReceivedEventArgs e)
                    {
                        if (!string.IsNullOrEmpty(e.Data)) AppendLog("[ERR] " + e.Data);
                    };
                    proc.Exited += delegate
                    {
                        bool wasCurrentProcess = false;
                        lock (_procLock)
                        {
                            if (_serverProcess == proc)
                            {
                                _serverProcess = null;
                                wasCurrentProcess = true;
                            }
                        }
                        if (!wasCurrentProcess) return;

                        bool unexpected = !_isExiting && !_stoppingByUser;
                        _serverRunning = false;
                        _telnetConnected = false;
                        _telnetState = "stopped";
                        SafeInvoke(delegate
                        {
                            AppendLog(unexpected ? "[SERVER] Server process stopped unexpectedly." : "[SERVER] Server process stopped.");
                            UpdateStatusUi();
                            if (unexpected && !Visible)
                            {
                                ShowTrayNotification(
                                    "MA2 Focus Server Stopped",
                                    "Server process stopped unexpectedly. Click to view log.",
                                    ToolTipIcon.Warning
                                );
                            }
                        });
                    };

                    _stoppingByUser = false;
                    proc.Start();
                    proc.BeginOutputReadLine();
                    proc.BeginErrorReadLine();
                    _serverProcess = proc;
                    _serverRunning = true;
                    RefreshPrimaryUrl();
                    AppendLog(string.Format("[SERVER] Starting on {0}:{1} (MA2 target {2}:{3})...", bindHost, _serverPort, _ma2Host, _ma2Port));
                    ThreadPool.QueueUserWorkItem(delegate
                    {
                        Thread.Sleep(1200);
                        PollTelnetStatusAsync();
                    });
                }
                catch (Exception ex)
                {
                    _serverRunning = false;
                    AppendLog("[ERROR] Failed to start server: " + ex.Message);
                }
            }
            UpdateStatusUi();
        }

        private void StopServer()
        {
            _stoppingByUser = true;
            Process proc = null;
            lock (_procLock)
            {
                proc = _serverProcess;
                _serverProcess = null;
            }
            if (proc != null)
            {
                try
                {
                    if (!proc.HasExited)
                    {
                        try
                        {
                            proc.StandardInput.Close();
                        }
                        catch
                        {
                            // ignore
                        }
                        if (!proc.WaitForExit(1800))
                        {
                            proc.Kill();
                        }
                    }
                }
                catch
                {
                    // ignore exit race
                }
                finally
                {
                    proc.Dispose();
                }
            }
            _serverRunning = false;
            _telnetConnected = false;
            _telnetState = "stopped";
            _telnetVersion = "";
            _telnetLastError = "";
            _artnetActive = false;
            _artnetUniverses = 0;
            _artnetPollCount = 0;
            _artnetDmxCount = 0;
            _clientCount = 0;
            _showSyncing = false;
            _showfileName = "";
            _showFixtureCount = 0;
            _showPatchFixtureCount = 0;
            _showGroupCount = 0;
            _showPresetCount = 0;
            _lastLoggedTelnetState = "";
            UpdateStatusUi();
        }

        private void RestartServer()
        {
            AppendLog("[SERVER] Restarting server...");
            StopServer();
            EnsureRuntimeAndStart();
        }

        private void PollTelnetStatusAsync()
        {
            if (!_serverRunning || _isExiting) return;
            string controlBase = GetControlBaseUrl();
            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    HttpWebRequest req = (HttpWebRequest)WebRequest.Create(controlBase + "/api/telnet");
                    req.Method = "GET";
                    req.Timeout = 1500;
                    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                    using (StreamReader sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                    {
                        string json = sr.ReadToEnd();
                        string state = ExtractJsonString(json, "state") ?? "disconnected";
                        string host = ExtractJsonString(json, "host") ?? _ma2Host;
                        int port = ExtractJsonInt(json, "port");
                        string version = ExtractJsonString(json, "ma2Version") ?? "";
                        string lastError = ExtractJsonString(json, "lastError") ?? "";
                        string prompt = ExtractJsonString(json, "prompt") ?? "";

                        _telnetState = state;
                        _telnetConnected = string.Equals(state, "connected", StringComparison.OrdinalIgnoreCase);
                        _telnetHost = string.IsNullOrEmpty(host) ? _ma2Host : host;
                        _telnetPort = port > 0 ? port : _ma2Port;
                        _telnetVersion = version;
                        _telnetLastError = lastError;

                        string stateKey = state + "|" + host;
                        if (stateKey != _lastLoggedTelnetState)
                        {
                            bool hadPrevious = !string.IsNullOrEmpty(_lastLoggedTelnetState);
                            string prevState = hadPrevious ? _lastLoggedTelnetState.Split('|')[0] : "";
                            _lastLoggedTelnetState = stateKey;
                            if (hadPrevious)
                            {
                                string hostText = string.IsNullOrEmpty(host) ? _ma2Host : host;
                                AppendLog(
                                    _telnetConnected
                                        ? string.Format("[STATUS] grandMA2 connected ({0} {1})", hostText, prompt)
                                        : string.Format("[STATUS] grandMA2 Telnet: {0}", state)
                                );

                                bool meaningfulTransition =
                                    string.Equals(state, "connected", StringComparison.OrdinalIgnoreCase) ||
                                    (string.Equals(prevState, "connected", StringComparison.OrdinalIgnoreCase) &&
                                     string.Equals(state, "disconnected", StringComparison.OrdinalIgnoreCase));
                                if (meaningfulTransition)
                                {
                                    bool connectedNow = _telnetConnected;
                                    SafeInvoke(delegate
                                    {
                                        if (!Visible && !_isExiting)
                                        {
                                            ShowTrayNotification(
                                                connectedNow ? "grandMA2 Connected" : "grandMA2 Disconnected",
                                                connectedNow
                                                    ? ("Telnet active on " + hostText)
                                                    : "Telnet connection to grandMA2 lost.",
                                                connectedNow ? ToolTipIcon.Info : ToolTipIcon.Warning
                                            );
                                        }
                                    });
                                }
                            }
                        }
                    }
                }
                catch
                {
                    _telnetConnected = false;
                    _telnetState = "unreachable";
                }
                try
                {
                    HttpWebRequest dmxReq = (HttpWebRequest)WebRequest.Create(controlBase + "/api/dmx/status");
                    dmxReq.Method = "GET";
                    dmxReq.Timeout = 1000;
                    using (HttpWebResponse dmxResp = (HttpWebResponse)dmxReq.GetResponse())
                    using (StreamReader dmxSr = new StreamReader(dmxResp.GetResponseStream(), Encoding.UTF8))
                    {
                        string dmxJson = dmxSr.ReadToEnd();
                        _artnetActive = ExtractJsonBool(dmxJson, "active");
                        _artnetUniverses = ExtractJsonInt(dmxJson, "universeCount");
                        _artnetDmxCount = ExtractJsonInt(dmxJson, "dmxPacketCount");
                        _artnetPollCount = ExtractJsonInt(dmxJson, "pollPacketCount");
                        _clientCount = ExtractJsonInt(dmxJson, "clientCount");
                    }
                }
                catch
                {
                    _artnetActive = false;
                    _artnetUniverses = 0;
                    _artnetDmxCount = 0;
                    _artnetPollCount = 0;
                    _clientCount = 0;
                }
                try
                {
                    HttpWebRequest sfReq = (HttpWebRequest)WebRequest.Create(controlBase + "/api/showfile?meta=1");
                    sfReq.Method = "GET";
                    sfReq.Timeout = 1000;
                    using (HttpWebResponse sfResp = (HttpWebResponse)sfReq.GetResponse())
                    using (StreamReader sfSr = new StreamReader(sfResp.GetResponseStream(), Encoding.UTF8))
                    {
                        string sfJson = sfSr.ReadToEnd();
                        _showSyncing = ExtractJsonBool(sfJson, "syncing");
                        _showfileName = ExtractJsonString(sfJson, "showfileName") ?? "";
                        _showFixtureCount = ExtractJsonInt(sfJson, "fixtureCount");
                        _showPatchFixtureCount = ExtractJsonInt(sfJson, "patchFixtureCount");
                        _showGroupCount = ExtractJsonInt(sfJson, "groupCount");
                        _showPresetCount = ExtractJsonInt(sfJson, "presetCount");
                    }
                }
                catch
                {
                    // leave last known showfile metadata
                }
                SafeInvoke(delegate
                {
                    RefreshPrimaryUrl();
                    UpdateStatusUi();
                });
            });
        }

        private static string ExtractJsonString(string json, string key)
        {
            Match m = Regex.Match(json, "\"" + Regex.Escape(key) + "\"\\s*:\\s*\"([^\"]*)\"");
            return m.Success ? m.Groups[1].Value : null;
        }

        private static bool ExtractJsonBool(string json, string key)
        {
            Match m = Regex.Match(json, "\"" + Regex.Escape(key) + "\"\\s*:\\s*(true|false)");
            return m.Success && string.Equals(m.Groups[1].Value, "true", StringComparison.OrdinalIgnoreCase);
        }

        private static int ExtractJsonInt(string json, string key)
        {
            Match m = Regex.Match(json, "\"" + Regex.Escape(key) + "\"\\s*:\\s*(\\d+)");
            int val;
            return m.Success && int.TryParse(m.Groups[1].Value, out val) ? val : 0;
        }

        private void UpdateStatusUi()
        {
            UpdateServerDetailText();

            if (_preparingRuntime)
            {
                _serverPill.Text = "SETUP";
                _serverPill.AccentColor = HubColors.Warning;
                _toggleBtn.Text = "Preparing...";
                _toggleBtn.ButtonStyle = HubButtonStyle.GhostOutline;
                _toggleBtn.Enabled = false;
                _restartBtn.Enabled = false;
                if (_menuToggleServer != null) _menuToggleServer.Text = "Preparing...";
            }
            else if (_serverRunning)
            {
                _serverPill.Text = "ONLINE";
                _serverPill.AccentColor = HubColors.Success;
                _toggleBtn.Text = "Stop Server";
                _toggleBtn.ButtonStyle = HubButtonStyle.GhostOutline;
                _toggleBtn.Enabled = true;
                _restartBtn.Enabled = true;
                if (_menuToggleServer != null) _menuToggleServer.Text = "Stop Server";
            }
            else
            {
                _serverPill.Text = "STOPPED";
                _serverPill.AccentColor = HubColors.Danger;
                _toggleBtn.Text = "Start Server";
                _toggleBtn.ButtonStyle = HubButtonStyle.PrimaryYellow;
                _toggleBtn.Enabled = true;
                _restartBtn.Enabled = true;
                if (_menuToggleServer != null) _menuToggleServer.Text = "Start Server";
            }

            if (_preparingRuntime)
            {
                _telnetPill.Text = "WAIT";
                _telnetPill.AccentColor = HubColors.Warning;
                _telnetDetailLabel.Text = "Extracting portable runtime...";
                _telnetDetailLabel.ForeColor = HubColors.TextMuted;

                _clientsPill.Text = "0 IDLE";
                _clientsPill.AccentColor = HubColors.TextMuted;
                _clientsDetailLabel.Text = "Starting HTTP server...";
                _clientsDetailLabel.ForeColor = HubColors.TextDim;

                _artnetPill.Text = "WAIT";
                _artnetPill.AccentColor = HubColors.Warning;
                _artnetDetailLabel.Text = "UDP 6454 · Preparing...";
                _artnetDetailLabel.ForeColor = HubColors.TextDim;

                SetTrayStatus(_iconAmber, "MA2 Focus Server — Preparing...");
            }
            else if (!_serverRunning)
            {
                _telnetPill.Text = "OFFLINE";
                _telnetPill.AccentColor = HubColors.Danger;
                _telnetDetailLabel.Text = "Server stopped";
                _telnetDetailLabel.ForeColor = HubColors.TextDim;
                _showfileDetailLabel.Text = "Showfile: —";
                _showfileDetailLabel.ForeColor = HubColors.TextDim;
                if (_resyncBtn != null) _resyncBtn.Enabled = false;

                _clientsPill.Text = "OFFLINE";
                _clientsPill.AccentColor = HubColors.Danger;
                _clientsDetailLabel.Text = "Server stopped";
                _clientsDetailLabel.ForeColor = HubColors.TextDim;

                _artnetPill.Text = "OFFLINE";
                _artnetPill.AccentColor = HubColors.Danger;
                _artnetDetailLabel.Text = "UDP 6454 · Server stopped";
                _artnetDetailLabel.ForeColor = HubColors.TextDim;

                SetTrayStatus(_iconRed, "MA2 Focus Server — Stopped");
            }
            else
            {
                // Card 3: Active Clients
                if (_clientCount > 0)
                {
                    _clientsPill.Text = string.Format("{0} LIVE", _clientCount);
                    _clientsPill.AccentColor = HubColors.Success;
                    _clientsDetailLabel.Text = _clientCount == 1
                        ? "1 remote session active"
                        : string.Format("{0} remote sessions active", _clientCount);
                    _clientsDetailLabel.ForeColor = HubColors.Success;
                }
                else
                {
                    _clientsPill.Text = "0 IDLE";
                    _clientsPill.AccentColor = HubColors.TextMuted;
                    _clientsDetailLabel.Text = "No client connected yet";
                    _clientsDetailLabel.ForeColor = HubColors.TextMuted;
                }

                // Card 4: Art-Net DMX
                if (_artnetActive)
                {
                    _artnetPill.Text = "LIVE";
                    _artnetPill.AccentColor = HubColors.Success;
                    _artnetDetailLabel.Text = string.Format("UDP 6454 · {0} {1}", _artnetUniverses, _artnetUniverses == 1 ? "universe" : "universes");
                    _artnetDetailLabel.ForeColor = HubColors.Success;
                }
                else if (_artnetPollCount > 0 && _artnetDmxCount == 0)
                {
                    _artnetPill.Text = "POLL ONLY";
                    _artnetPill.AccentColor = HubColors.Warning;
                    _artnetDetailLabel.Text = "Enable Art-Net OutputBroadcast";
                    _artnetDetailLabel.ForeColor = HubColors.Warning;
                }
                else
                {
                    _artnetPill.Text = "STANDBY";
                    _artnetPill.AccentColor = HubColors.TextMuted;
                    _artnetDetailLabel.Text = "UDP 6454 · No ArtDmx frames";
                    _artnetDetailLabel.ForeColor = HubColors.TextMuted;
                }

                // Card 2: grandMA2 Telnet + Active Showfile Summary
                string hostPort = string.Format("{0}:{1}", _telnetHost, _telnetPort);
                if (_resyncBtn != null) _resyncBtn.Enabled = _telnetConnected && !_showSyncing;
                if (_telnetConnected)
                {
                    _telnetPill.Text = _showSyncing ? "SYNCING" : "CONNECTED";
                    _telnetPill.AccentColor = _showSyncing ? HubColors.Warning : HubColors.Success;
                    _telnetDetailLabel.Text = string.IsNullOrEmpty(_telnetVersion)
                        ? hostPort
                        : string.Format("{0} · v{1}", hostPort, _telnetVersion);
                    _telnetDetailLabel.ForeColor = HubColors.Success;
                    if (_showSyncing)
                    {
                        _showfileDetailLabel.Text = "Syncing showfile from MA2...";
                        _showfileDetailLabel.ForeColor = HubColors.Warning;
                    }
                    else if (!string.IsNullOrEmpty(_showfileName) || _showFixtureCount > 0)
                    {
                        string fixPart = _showPatchFixtureCount > 0
                            ? string.Format("{0}+{1}F", _showFixtureCount, _showPatchFixtureCount)
                            : string.Format("{0}F", _showFixtureCount);
                        string showLabel = string.IsNullOrEmpty(_showfileName) ? "Synced" : _showfileName;
                        _showfileDetailLabel.Text = string.Format("{0} · {1} {2}G {3}P", showLabel, fixPart, _showGroupCount, _showPresetCount);
                        _showfileDetailLabel.ForeColor = HubColors.TextMuted;
                    }
                    else
                    {
                        _showfileDetailLabel.Text = "Showfile: waiting for sync...";
                        _showfileDetailLabel.ForeColor = HubColors.TextDim;
                    }
                    SetTrayStatus(_iconGreen, string.Format("MA2 Focus — MA2 OK · {0} {1}", _clientCount, _clientCount == 1 ? "client" : "clients"));
                }
                else if (_telnetState == "reconnecting" || _telnetState == "connecting")
                {
                    _telnetPill.Text = "CONNECTING";
                    _telnetPill.AccentColor = HubColors.Warning;
                    _telnetDetailLabel.Text = "Connecting " + hostPort + "...";
                    _telnetDetailLabel.ForeColor = HubColors.Warning;
                    _showfileDetailLabel.Text = "Showfile: —";
                    _showfileDetailLabel.ForeColor = HubColors.TextDim;
                    SetTrayStatus(_iconAmber, "MA2 Focus — Server ON · MA2 connecting");
                }
                else
                {
                    _telnetPill.Text = "RETRYING";
                    _telnetPill.AccentColor = HubColors.Warning;
                    _telnetDetailLabel.Text = !string.IsNullOrEmpty(_telnetLastError)
                        ? _telnetLastError
                        : ("Retrying " + hostPort + "...");
                    _telnetDetailLabel.ForeColor = HubColors.TextMuted;
                    _showfileDetailLabel.Text = "Showfile: —";
                    _showfileDetailLabel.ForeColor = HubColors.TextDim;
                    SetTrayStatus(_iconAmber, "MA2 Focus — Server ON · MA2 retrying");
                }
            }
        }

        private void SetTrayStatus(Icon icon, string tooltip)
        {
            if (tooltip.Length > 63) tooltip = tooltip.Substring(0, 63);
            if (_trayIcon == null) return;
            if (!ReferenceEquals(_currentTrayIcon, icon))
            {
                _currentTrayIcon = icon;
                _trayIcon.Icon = icon;
            }
            if (!string.Equals(_currentTrayTooltip, tooltip, StringComparison.Ordinal))
            {
                _currentTrayTooltip = tooltip;
                _trayIcon.Text = tooltip;
            }
        }

        private void ShowTrayNotification(string title, string text, ToolTipIcon icon)
        {
            if (_trayIcon == null || _isExiting) return;
            DateTime now = DateTime.UtcNow;
            if ((now - _lastNotifyUtc).TotalSeconds < 8) return;
            _lastNotifyUtc = now;
            _trayIcon.ShowBalloonTip(2500, title, text, icon);
        }

        private void AppendLog(string message)
        {
            string line = string.Format("[{0}] {1}", DateTime.Now.ToString("HH:mm:ss"), message);
            SafeInvoke(delegate
            {
                _logLines.Enqueue(line);
                while (_logLines.Count > MaxLogLines)
                {
                    _logLines.Dequeue();
                }
                _logBox.Text = string.Join(Environment.NewLine, _logLines.ToArray());
                _logBox.SelectionStart = _logBox.TextLength;
                _logBox.ScrollToCaret();
            });
        }

        private void OpenBrowser()
        {
            try
            {
                Process.Start(GetControlBaseUrl());
            }
            catch (Exception ex)
            {
                AppendLog("[ERROR] Failed to open browser: " + ex.Message);
            }
        }

        private void TriggerForceSync()
        {
            if (!_serverRunning || !_telnetConnected || _showSyncing)
            {
                AppendLog("[INFO] Connect to grandMA2 first before re-syncing.");
                return;
            }
            _showSyncing = true;
            UpdateStatusUi();
            string url = GetControlBaseUrl() + "/api/telnet";
            AppendLog("[SYNC] Manual re-sync triggered from server window...");
            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                    req.Method = "POST";
                    req.ContentType = "application/json";
                    req.Timeout = 45000;
                    byte[] body = Encoding.UTF8.GetBytes("{\"action\":\"sync\"}");
                    req.ContentLength = body.Length;
                    using (Stream st = req.GetRequestStream())
                    {
                        st.Write(body, 0, body.Length);
                    }
                    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                    using (StreamReader sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                    {
                        sr.ReadToEnd();
                    }
                    AppendLog("[SYNC] Re-sync complete.");
                }
                catch (Exception ex)
                {
                    AppendLog("[ERROR] Re-sync failed: " + ex.Message);
                }
                finally
                {
                    _showSyncing = false;
                    PollTelnetStatusAsync();
                }
            });
        }

        private static string EscapeJson(string s)
        {
            if (s == null) return "";
            return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", "").Replace("\n", "");
        }

        private void LoadConfig()
        {
            try
            {
                if (!File.Exists(_configPath)) return;
                string json = File.ReadAllText(_configPath, Encoding.UTF8);
                int sp = ExtractJsonInt(json, "serverPort");
                if (sp >= 1 && sp <= 65535) _serverPort = sp;
                if (json.Contains("\"lanMode\"")) _lanMode = ExtractJsonBool(json, "lanMode");
                if (json.Contains("\"bindAdapterOnly\"")) _bindAdapterOnly = ExtractJsonBool(json, "bindAdapterOnly");
                string sel = ExtractJsonString(json, "selectedAdapterIp");
                if (!string.IsNullOrEmpty(sel)) _selectedAdapterIp = sel;
                string mh = ExtractJsonString(json, "ma2Host");
                if (!string.IsNullOrEmpty(mh)) _ma2Host = mh;
                int mp = ExtractJsonInt(json, "ma2Port");
                if (mp >= 1 && mp <= 65535) _ma2Port = mp;
                string mu = ExtractJsonString(json, "ma2User");
                if (!string.IsNullOrEmpty(mu)) _ma2User = mu;
                string mw = ExtractJsonString(json, "ma2Pass");
                if (mw != null) _ma2Pass = mw;
            }
            catch
            {
                // fall back safely to defaults on unreadable config
            }
        }

        private void SaveConfig()
        {
            try
            {
                string dir = Path.GetDirectoryName(_configPath);
                if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir))
                {
                    Directory.CreateDirectory(dir);
                }
                string json = "{\r\n" +
                    "  \"serverPort\": " + _serverPort + ",\r\n" +
                    "  \"lanMode\": " + (_lanMode ? "true" : "false") + ",\r\n" +
                    "  \"bindAdapterOnly\": " + (_bindAdapterOnly ? "true" : "false") + ",\r\n" +
                    "  \"selectedAdapterIp\": \"" + EscapeJson(_selectedAdapterIp ?? "") + "\",\r\n" +
                    "  \"ma2Host\": \"" + EscapeJson(_ma2Host) + "\",\r\n" +
                    "  \"ma2Port\": " + _ma2Port + ",\r\n" +
                    "  \"ma2User\": \"" + EscapeJson(_ma2User) + "\",\r\n" +
                    "  \"ma2Pass\": \"" + EscapeJson(_ma2Pass) + "\"\r\n" +
                    "}\r\n";
                File.WriteAllText(_configPath, json, Encoding.UTF8);
            }
            catch (Exception ex)
            {
                AppendLog("[WARN] Failed to save config.json: " + ex.Message);
            }
        }

        private void ApplyHubDialogChrome(Form dlg, string title, int width, int height)
        {
            dlg.Text = title;
            dlg.FormBorderStyle = FormBorderStyle.None;
            dlg.MaximizeBox = false;
            dlg.MinimizeBox = false;
            dlg.ShowInTaskbar = false;
            dlg.StartPosition = FormStartPosition.CenterParent;
            dlg.BackColor = HubColors.Bg;
            dlg.ForeColor = HubColors.Text;
            dlg.Font = new Font("Segoe UI", 9F, FontStyle.Regular);
            dlg.ClientSize = new Size(width, height);
            dlg.Icon = _baseIcon != null ? _baseIcon : _iconAmber;

            dlg.HandleCreated += delegate
            {
                try
                {
                    int pref = DWMWCP_ROUND;
                    DwmSetWindowAttribute(dlg.Handle, DWMWA_WINDOW_CORNER_PREFERENCE, ref pref, sizeof(int));
                }
                catch
                {
                    // ignore on older Windows
                }
            };

            dlg.Paint += delegate(object s, PaintEventArgs e)
            {
                using (Pen borderPen = new Pen(HubColors.Border, 1))
                {
                    e.Graphics.DrawRectangle(borderPen, 0, 0, dlg.ClientSize.Width - 1, dlg.ClientSize.Height - 1);
                }
            };

            Panel titleBar = new Panel();
            titleBar.Location = new Point(1, 1);
            titleBar.Size = new Size(width - 2, 34);
            titleBar.BackColor = HubColors.TitleBar;
            titleBar.Paint += delegate(object s, PaintEventArgs e)
            {
                using (Pen line = new Pen(HubColors.Divider, 1))
                {
                    e.Graphics.DrawLine(line, 0, titleBar.Height - 1, titleBar.Width, titleBar.Height - 1);
                }
            };
            MouseEventHandler drag = delegate(object s, MouseEventArgs e)
            {
                if (e.Button == MouseButtons.Left)
                {
                    ReleaseCapture();
                    SendMessage(dlg.Handle, WM_NCLBUTTONDOWN, HTCAPTION, 0);
                }
            };
            titleBar.MouseDown += drag;
            dlg.Controls.Add(titleBar);

            PictureBox miniIcon = new PictureBox();
            miniIcon.Location = new Point(12, 8);
            miniIcon.Size = new Size(18, 18);
            miniIcon.SizeMode = PictureBoxSizeMode.Zoom;
            miniIcon.BackColor = Color.Transparent;
            if (_brandBitmap != null) miniIcon.Image = _brandBitmap;
            miniIcon.MouseDown += drag;
            titleBar.Controls.Add(miniIcon);

            Label winTitle = new Label();
            winTitle.Text = title;
            winTitle.Font = new Font("Segoe UI", 8.5F, FontStyle.Regular);
            winTitle.ForeColor = HubColors.TextMuted;
            winTitle.Location = new Point(36, 9);
            winTitle.AutoSize = true;
            winTitle.BackColor = Color.Transparent;
            winTitle.MouseDown += drag;
            titleBar.Controls.Add(winTitle);

            HubTitleButton btnClose = new HubTitleButton();
            btnClose.Location = new Point(width - 42, 0);
            btnClose.Size = new Size(40, 33);
            btnClose.IsCloseButton = true;
            btnClose.Click += delegate { dlg.Close(); };
            titleBar.Controls.Add(btnClose);
        }

        private static int CompareVersions(string a, string b)
        {
            int[] pa = ParseVersionParts(a);
            int[] pb = ParseVersionParts(b);
            for (int i = 0; i < 3; i++)
            {
                if (pa[i] != pb[i]) return pa[i] < pb[i] ? -1 : 1;
            }
            return 0;
        }

        private static int[] ParseVersionParts(string ver)
        {
            int[] parts = new int[3];
            if (string.IsNullOrEmpty(ver)) return parts;
            string cleaned = ver.Trim();
            if (cleaned.StartsWith("v", StringComparison.OrdinalIgnoreCase)) cleaned = cleaned.Substring(1);
            int dash = cleaned.IndexOf('-');
            if (dash >= 0) cleaned = cleaned.Substring(0, dash);
            string[] split = cleaned.Split('.');
            for (int i = 0; i < 3 && i < split.Length; i++)
            {
                int n;
                if (int.TryParse(split[i].Trim(), out n) && n >= 0) parts[i] = n;
            }
            return parts;
        }

        private static string ExtractJsonStringUnescaped(string json, string key)
        {
            if (string.IsNullOrEmpty(json)) return null;
            string token = "\"" + key + "\"";
            int idx = json.IndexOf(token, StringComparison.Ordinal);
            while (idx >= 0)
            {
                int pos = idx + token.Length;
                while (pos < json.Length && char.IsWhiteSpace(json[pos])) pos++;
                if (pos < json.Length && json[pos] == ':')
                {
                    pos++;
                    while (pos < json.Length && char.IsWhiteSpace(json[pos])) pos++;
                    if (pos < json.Length && json[pos] == '"')
                    {
                        pos++;
                        StringBuilder sb = new StringBuilder();
                        while (pos < json.Length)
                        {
                            char c = json[pos++];
                            if (c == '"') return sb.ToString();
                            if (c == '\\' && pos < json.Length)
                            {
                                char esc = json[pos++];
                                if (esc == 'n') sb.Append('\n');
                                else if (esc == 'r') sb.Append('\r');
                                else if (esc == 't') sb.Append('\t');
                                else if (esc == '"' || esc == '\\' || esc == '/') sb.Append(esc);
                                else if (esc == 'u' && pos + 4 <= json.Length)
                                {
                                    int code;
                                    if (int.TryParse(json.Substring(pos, 4), System.Globalization.NumberStyles.HexNumber, null, out code))
                                    {
                                        sb.Append((char)code);
                                    }
                                    pos += 4;
                                }
                                else sb.Append(esc);
                            }
                            else
                            {
                                sb.Append(c);
                            }
                        }
                        return sb.ToString();
                    }
                    return null;
                }
                idx = json.IndexOf(token, idx + token.Length, StringComparison.Ordinal);
            }
            return null;
        }

        private static long ExtractJsonLong(string json, string key)
        {
            Match m = Regex.Match(json, "\"" + Regex.Escape(key) + "\"\\s*:\\s*(\\d+)");
            long val;
            return m.Success && long.TryParse(m.Groups[1].Value, out val) ? val : 0;
        }

        private static List<string> ExtractAssetsObjects(string json)
        {
            List<string> items = new List<string>();
            int keyIdx = json.IndexOf("\"assets\"", StringComparison.Ordinal);
            if (keyIdx < 0) return items;
            int arrStart = json.IndexOf('[', keyIdx);
            if (arrStart < 0) return items;

            int depth = 0;
            int objStart = -1;
            bool inStr = false;
            bool escape = false;
            for (int i = arrStart + 1; i < json.Length; i++)
            {
                char c = json[i];
                if (inStr)
                {
                    if (escape) escape = false;
                    else if (c == '\\') escape = true;
                    else if (c == '"') inStr = false;
                    continue;
                }
                if (c == '"') { inStr = true; continue; }
                if (c == ']' && depth == 0) break;
                if (c == '{')
                {
                    if (depth == 0) objStart = i;
                    depth++;
                }
                else if (c == '}' && depth > 0)
                {
                    depth--;
                    if (depth == 0 && objStart >= 0)
                    {
                        items.Add(json.Substring(objStart, i - objStart + 1));
                        objStart = -1;
                    }
                }
            }
            return items;
        }

        private static UpdateInfo ParseLatestRelease(string json)
        {
            string tag = ExtractJsonStringUnescaped(json, "tag_name");
            if (string.IsNullOrEmpty(tag)) return null;
            string htmlUrl = ExtractJsonStringUnescaped(json, "html_url") ?? "https://github.com/zokuse/ma2-focus/releases/latest";
            string body = ExtractJsonStringUnescaped(json, "body") ?? "";

            string exeName = null;
            string exeUrl = null;
            long exeSize = 0;
            string shaUrl = null;

            List<string> assets = ExtractAssetsObjects(json);
            foreach (string assetJson in assets)
            {
                string name = ExtractJsonStringUnescaped(assetJson, "name");
                string url = ExtractJsonStringUnescaped(assetJson, "browser_download_url");
                if (string.IsNullOrEmpty(name) || string.IsNullOrEmpty(url)) continue;
                if (name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
                {
                    if (exeUrl == null || name.IndexOf("MA2-Focus-Server", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        exeName = name;
                        exeUrl = url;
                        exeSize = ExtractJsonLong(assetJson, "size");
                    }
                }
                else if (name.EndsWith(".sha256", StringComparison.OrdinalIgnoreCase))
                {
                    if (shaUrl == null || name.IndexOf("MA2-Focus-Server", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        shaUrl = url;
                    }
                }
            }

            if (string.IsNullOrEmpty(exeUrl)) return null;

            return new UpdateInfo
            {
                TagName = tag,
                VersionText = tag.StartsWith("v", StringComparison.OrdinalIgnoreCase) ? tag : ("v" + tag),
                HtmlUrl = htmlUrl,
                Body = body,
                ExeName = exeName,
                ExeUrl = exeUrl,
                ExeSize = exeSize,
                Sha256Url = shaUrl
            };
        }

        private void CheckForUpdatesAsync(bool manual, Action<UpdateInfo, string> onDone)
        {
            if (_checkingUpdates || _isExiting) return;
            _checkingUpdates = true;
            ThreadPool.QueueUserWorkItem(delegate
            {
                UpdateInfo found = null;
                string err = null;
                try
                {
                    HttpWebRequest req = (HttpWebRequest)WebRequest.Create(GitHubReleasesApiUrl);
                    req.Method = "GET";
                    req.Accept = "application/vnd.github+json";
                    req.UserAgent = "MA2-Focus-Server/" + _appVersion;
                    req.Timeout = manual ? 8000 : 4500;
                    req.ReadWriteTimeout = manual ? 8000 : 4500;
                    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                    using (StreamReader sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                    {
                        string json = sr.ReadToEnd();
                        UpdateInfo latest = ParseLatestRelease(json);
                        if (latest != null && CompareVersions(_appVersion, latest.TagName) < 0)
                        {
                            found = latest;
                        }
                    }
                }
                catch
                {
                    if (manual) err = "Offline or unable to reach GitHub Releases.";
                }
                finally
                {
                    _checkingUpdates = false;
                }

                SafeInvoke(delegate
                {
                    if (found != null)
                    {
                        _availableUpdate = found;
                        if (_updateBtn != null)
                        {
                            _updateBtn.Text = "Update " + found.VersionText;
                            _updateBtn.Visible = true;
                        }
                        AppendLog("[UPDATE] New version available: " + found.VersionText + " (current " + _appVersion + ").");
                        if (!manual && !_updateBalloonShown && !Visible && !_isExiting)
                        {
                            _updateBalloonShown = true;
                            ShowTrayNotification(
                                "Update Available: " + found.VersionText,
                                "Open MA2 Focus Server to review and install.",
                                ToolTipIcon.Info
                            );
                        }
                    }
                    if (onDone != null) onDone(found, err);
                });
            });
        }

        private static string ComputeFileSha256(string filePath)
        {
            using (FileStream fs = File.OpenRead(filePath))
            using (SHA256 sha = SHA256.Create())
            {
                byte[] hash = sha.ComputeHash(fs);
                StringBuilder sb = new StringBuilder(hash.Length * 2);
                for (int i = 0; i < hash.Length; i++)
                {
                    sb.Append(hash[i].ToString("x2"));
                }
                return sb.ToString();
            }
        }

        private static bool HasValidPeHeader(string filePath)
        {
            using (FileStream fs = File.OpenRead(filePath))
            {
                if (fs.Length < 1024 * 1024) return false;
                int b0 = fs.ReadByte();
                int b1 = fs.ReadByte();
                return b0 == 'M' && b1 == 'Z';
            }
        }

        private static bool CanWriteTargetDirectory(string exePath)
        {
            try
            {
                string dir = Path.GetDirectoryName(exePath);
                if (string.IsNullOrEmpty(dir)) return false;
                string probe = Path.Combine(dir, ".vma2_write_test_" + Guid.NewGuid().ToString("N"));
                File.WriteAllText(probe, "ok");
                File.Delete(probe);
                return true;
            }
            catch
            {
                return false;
            }
        }

        private void ShowUpdateDialog(UpdateInfo info)
        {
            if (info == null) return;
            using (Form dlg = new Form())
            {
                ApplyHubDialogChrome(dlg, "Update MA2 Focus Server", 448, 338);

                bool downloading = false;
                bool cancelRequested = false;
                int progressPct = 0;

                Label verLbl = new Label();
                verLbl.Text = string.Format("{0}  →  {1}", _appVersion, info.VersionText);
                verLbl.Font = new Font("Consolas", 11F, FontStyle.Bold);
                verLbl.ForeColor = HubColors.AccentSoftText;
                verLbl.Location = new Point(22, 48);
                verLbl.AutoSize = true;
                dlg.Controls.Add(verLbl);

                string sizeText = info.ExeSize > 0
                    ? string.Format("{0:0.0} MB · {1}", info.ExeSize / (1024.0 * 1024.0), info.ExeName)
                    : info.ExeName;
                Label metaLbl = new Label();
                metaLbl.Text = sizeText;
                metaLbl.Font = new Font("Segoe UI", 8F, FontStyle.Regular);
                metaLbl.ForeColor = HubColors.TextMuted;
                metaLbl.Location = new Point(22, 72);
                metaLbl.Size = new Size(404, 18);
                metaLbl.AutoEllipsis = true;
                dlg.Controls.Add(metaLbl);

                RoundedCardPanel notesCard = new RoundedCardPanel();
                notesCard.CornerRadius = 6;
                notesCard.FillColor = HubColors.InputBg;
                notesCard.BorderColor = HubColors.Border;
                notesCard.Location = new Point(22, 96);
                notesCard.Size = new Size(404, 134);
                dlg.Controls.Add(notesCard);

                TextBox notesBox = new TextBox();
                notesBox.Multiline = true;
                notesBox.ReadOnly = true;
                notesBox.ScrollBars = ScrollBars.Vertical;
                notesBox.BackColor = HubColors.InputBg;
                notesBox.ForeColor = HubColors.Text;
                notesBox.Font = new Font("Segoe UI", 8.25F, FontStyle.Regular);
                notesBox.BorderStyle = BorderStyle.None;
                notesBox.Location = new Point(10, 8);
                notesBox.Size = new Size(384, 118);
                string cleanedBody = string.IsNullOrEmpty(info.Body)
                    ? "Release notes available on GitHub."
                    : info.Body.Replace("\r\n", "\n").Replace("\n", Environment.NewLine);
                notesBox.Text = cleanedBody;
                notesBox.HandleCreated += ApplyDarkScrollbar;
                notesCard.Controls.Add(notesBox);

                Panel progBar = new Panel();
                progBar.Location = new Point(22, 240);
                progBar.Size = new Size(404, 8);
                progBar.BackColor = Color.Transparent;
                progBar.Paint += delegate(object s, PaintEventArgs e)
                {
                    e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
                    Rectangle track = new Rectangle(0, 0, progBar.Width - 1, progBar.Height - 1);
                    using (GraphicsPath tp = HubDraw.RoundedRect(track, 4))
                    using (SolidBrush tb = new SolidBrush(HubColors.InputBg))
                    using (Pen pen = new Pen(HubColors.Border, 1f))
                    {
                        e.Graphics.FillPath(tb, tp);
                        e.Graphics.DrawPath(pen, tp);
                    }
                    if (progressPct > 0)
                    {
                        int fillW = Math.Max(8, (int)Math.Round((progBar.Width - 2) * (Math.Min(100, progressPct) / 100.0)));
                        Rectangle fill = new Rectangle(1, 1, fillW, progBar.Height - 2);
                        using (GraphicsPath fp = HubDraw.RoundedRect(fill, 3))
                        using (SolidBrush fb = new SolidBrush(HubColors.Accent))
                        {
                            e.Graphics.FillPath(fb, fp);
                        }
                    }
                };
                dlg.Controls.Add(progBar);

                Label statusLbl = new Label();
                statusLbl.Text = string.IsNullOrEmpty(info.Sha256Url)
                    ? "Ready to download (opt-in manual update)."
                    : "Ready to download · SHA-256 checksum verified automatically.";
                statusLbl.Font = new Font("Segoe UI", 7.75F, FontStyle.Regular);
                statusLbl.ForeColor = HubColors.TextDim;
                statusLbl.Location = new Point(22, 255);
                statusLbl.Size = new Size(404, 18);
                statusLbl.AutoEllipsis = true;
                dlg.Controls.Add(statusLbl);

                HubButton btnGitHub = new HubButton();
                btnGitHub.Text = "GitHub";
                btnGitHub.ButtonStyle = HubButtonStyle.GhostOutline;
                btnGitHub.Location = new Point(22, 286);
                btnGitHub.Size = new Size(84, 32);
                btnGitHub.Click += delegate
                {
                    try { Process.Start(info.HtmlUrl); } catch { }
                };
                dlg.Controls.Add(btnGitHub);

                HubButton btnCancel = new HubButton();
                btnCancel.Text = "Later";
                btnCancel.ButtonStyle = HubButtonStyle.GhostOutline;
                btnCancel.Location = new Point(196, 286);
                btnCancel.Size = new Size(84, 32);
                btnCancel.Click += delegate
                {
                    if (downloading)
                    {
                        cancelRequested = true;
                        btnCancel.Enabled = false;
                        statusLbl.Text = "Cancelling download...";
                    }
                    else
                    {
                        dlg.Close();
                    }
                };
                dlg.Controls.Add(btnCancel);

                HubButton btnInstall = new HubButton();
                btnInstall.Text = "Download & Install";
                btnInstall.ButtonStyle = HubButtonStyle.PrimaryYellow;
                btnInstall.Location = new Point(288, 286);
                btnInstall.Size = new Size(138, 32);
                btnInstall.Click += delegate
                {
                    if (downloading) return;
                    string currentExe = Application.ExecutablePath;
                    if (!CanWriteTargetDirectory(currentExe))
                    {
                        statusLbl.Text = "Cannot overwrite current folder (permission denied). Use GitHub link.";
                        statusLbl.ForeColor = HubColors.Warning;
                        return;
                    }

                    downloading = true;
                    cancelRequested = false;
                    btnInstall.Enabled = false;
                    btnInstall.Text = "Downloading...";
                    btnCancel.Text = "Cancel";
                    statusLbl.ForeColor = HubColors.TextMuted;
                    statusLbl.Text = "Connecting to GitHub Releases...";

                    ThreadPool.QueueUserWorkItem(delegate
                    {
                        string updateDir = Path.Combine(
                            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                            "VirtualGrandMA2",
                            "updates"
                        );
                        string tempExe = Path.Combine(updateDir, "download_" + Guid.NewGuid().ToString("N") + ".exe");
                        try
                        {
                            Directory.CreateDirectory(updateDir);

                            HttpWebRequest dlReq = (HttpWebRequest)WebRequest.Create(info.ExeUrl);
                            dlReq.Method = "GET";
                            dlReq.AllowAutoRedirect = true;
                            dlReq.UserAgent = "MA2-Focus-Server/" + _appVersion;
                            dlReq.Timeout = 15000;
                            dlReq.ReadWriteTimeout = 30000;

                            using (HttpWebResponse dlResp = (HttpWebResponse)dlReq.GetResponse())
                            using (Stream rs = dlResp.GetResponseStream())
                            using (FileStream fs = File.Create(tempExe))
                            {
                                long total = dlResp.ContentLength > 0 ? dlResp.ContentLength : info.ExeSize;
                                byte[] buf = new byte[65536];
                                long done = 0;
                                int lastPct = -1;
                                int read;
                                while ((read = rs.Read(buf, 0, buf.Length)) > 0)
                                {
                                    if (cancelRequested) throw new OperationCanceledException("Download cancelled.");
                                    fs.Write(buf, 0, read);
                                    done += read;
                                    int pct = total > 0 ? (int)Math.Min(100, (done * 100) / total) : 0;
                                    if (pct != lastPct)
                                    {
                                        lastPct = pct;
                                        double doneMb = done / (1024.0 * 1024.0);
                                        double totalMb = total > 0 ? total / (1024.0 * 1024.0) : 0;
                                        SafeInvoke(delegate
                                        {
                                            if (dlg.IsDisposed) return;
                                            progressPct = pct;
                                            progBar.Invalidate();
                                            statusLbl.Text = totalMb > 0
                                                ? string.Format("Downloading {0:0.0} / {1:0.0} MB ({2}%)...", doneMb, totalMb, pct)
                                                : string.Format("Downloading {0:0.0} MB...", doneMb);
                                        });
                                    }
                                }
                            }

                            if (!HasValidPeHeader(tempExe))
                            {
                                throw new InvalidDataException("Downloaded file is not a valid Windows executable.");
                            }

                            if (!string.IsNullOrEmpty(info.Sha256Url))
                            {
                                SafeInvoke(delegate
                                {
                                    if (dlg.IsDisposed) return;
                                    statusLbl.Text = "Verifying SHA-256 checksum...";
                                });
                                string expectedHash = null;
                                HttpWebRequest shaReq = (HttpWebRequest)WebRequest.Create(info.Sha256Url);
                                shaReq.Method = "GET";
                                shaReq.AllowAutoRedirect = true;
                                shaReq.UserAgent = "MA2-Focus-Server/" + _appVersion;
                                shaReq.Timeout = 10000;
                                using (HttpWebResponse shaResp = (HttpWebResponse)shaReq.GetResponse())
                                using (StreamReader sr = new StreamReader(shaResp.GetResponseStream(), Encoding.ASCII))
                                {
                                    string shaText = sr.ReadToEnd().Trim();
                                    Match hm = Regex.Match(shaText, @"\b([0-9a-fA-F]{64})\b");
                                    if (hm.Success) expectedHash = hm.Groups[1].Value.ToLowerInvariant();
                                }
                                if (string.IsNullOrEmpty(expectedHash))
                                {
                                    throw new InvalidDataException("Could not parse .sha256 checksum from release.");
                                }
                                string actualHash = ComputeFileSha256(tempExe);
                                if (!string.Equals(actualHash, expectedHash, StringComparison.OrdinalIgnoreCase))
                                {
                                    throw new InvalidDataException("SHA-256 checksum mismatch! Update aborted.");
                                }
                            }

                            int currentPid = Process.GetCurrentProcess().Id;
                            string backupExe = currentExe + ".bak";
                            string scriptPath = Path.Combine(updateDir, "apply-update.cmd");
                            string script = string.Join("\r\n", new string[]
                            {
                                "@echo off",
                                "setlocal",
                                "set \"TARGET=" + currentExe + "\"",
                                "set \"NEWEXE=" + tempExe + "\"",
                                "set \"BACKUP=" + backupExe + "\"",
                                "set \"OLD_PID=" + currentPid + "\"",
                                ":waitloop",
                                "tasklist /FI \"PID eq %OLD_PID%\" 2>NUL | find /I \"%OLD_PID%\" >NUL",
                                "if not errorlevel 1 (",
                                "  ping -n 2 127.0.0.1 >NUL",
                                "  goto waitloop",
                                ")",
                                "if exist \"%BACKUP%\" del /f /q \"%BACKUP%\" >NUL 2>&1",
                                "set /a tries=0",
                                ":copyloop",
                                "if exist \"%TARGET%\" copy /y \"%TARGET%\" \"%BACKUP%\" >NUL 2>&1",
                                "copy /y \"%NEWEXE%\" \"%TARGET%\" >NUL 2>&1",
                                "if errorlevel 1 (",
                                "  set /a tries+=1",
                                "  if %tries% GEQ 10 goto fail",
                                "  ping -n 2 127.0.0.1 >NUL",
                                "  goto copyloop",
                                ")",
                                "del /f /q \"%NEWEXE%\" >NUL 2>&1",
                                "start \"\" \"%TARGET%\"",
                                "del /f /q \"%~f0\" >NUL 2>&1",
                                "exit /b 0",
                                ":fail",
                                "start \"\" \"%TARGET%\"",
                                "del /f /q \"%~f0\" >NUL 2>&1",
                                "exit /b 1",
                                ""
                            });
                            File.WriteAllText(scriptPath, script, Encoding.ASCII);

                            SafeInvoke(delegate
                            {
                                if (!dlg.IsDisposed)
                                {
                                    progressPct = 100;
                                    progBar.Invalidate();
                                    statusLbl.ForeColor = HubColors.Success;
                                    statusLbl.Text = "Verified! Restarting into " + info.VersionText + "...";
                                }
                                AppendLog("[UPDATE] Installing " + info.VersionText + " and restarting...");
                                ProcessStartInfo psi = new ProcessStartInfo();
                                psi.FileName = "cmd.exe";
                                psi.Arguments = "/c \"" + scriptPath + "\"";
                                psi.WindowStyle = ProcessWindowStyle.Hidden;
                                psi.CreateNoWindow = true;
                                psi.UseShellExecute = false;
                                Process.Start(psi);
                                if (!dlg.IsDisposed) dlg.Close();
                                ExitApp();
                            });
                        }
                        catch (Exception ex)
                        {
                            try { if (File.Exists(tempExe)) File.Delete(tempExe); } catch { }
                            SafeInvoke(delegate
                            {
                                downloading = false;
                                if (dlg.IsDisposed) return;
                                btnInstall.Enabled = true;
                                btnInstall.Text = "Download & Install";
                                btnCancel.Enabled = true;
                                btnCancel.Text = "Later";
                                progressPct = 0;
                                progBar.Invalidate();
                                statusLbl.ForeColor = ex is OperationCanceledException ? HubColors.TextMuted : HubColors.Danger;
                                statusLbl.Text = ex.Message;
                                AppendLog("[UPDATE] " + ex.Message);
                            });
                        }
                    });
                };
                dlg.Controls.Add(btnInstall);

                dlg.FormClosing += delegate
                {
                    if (downloading) cancelRequested = true;
                };
                dlg.KeyPreview = true;
                dlg.KeyDown += delegate(object s, KeyEventArgs e)
                {
                    if (e.KeyCode == Keys.Escape && !downloading) dlg.Close();
                };
                dlg.ShowDialog(this);
            }
        }

        private void ShowSettingsDialog()
        {
            using (Form dlg = new Form())
            {
                ApplyHubDialogChrome(dlg, "MA2 Focus Server Settings", 420, 412);

                Func<Control, string, int, int, int, string, bool, HubTextBox> addField =
                    delegate(Control parent, string label, int x, int y, int width, string val, bool secret)
                {
                    Label lbl = new Label();
                    lbl.Text = label;
                    lbl.Font = new Font("Segoe UI", 7.5F, FontStyle.Bold);
                    lbl.ForeColor = HubColors.TextMuted;
                    lbl.Location = new Point(x, y);
                    lbl.AutoSize = true;
                    parent.Controls.Add(lbl);

                    HubTextBox tb = new HubTextBox();
                    tb.Text = val;
                    tb.UsePassword = secret;
                    tb.Location = new Point(x, y + 18);
                    tb.Size = new Size(width, 34);
                    parent.Controls.Add(tb);
                    return tb;
                };

                // Section 1: WEB SERVER
                HubSectionHeader webHdr = new HubSectionHeader();
                webHdr.Text = "WEB SERVER";
                webHdr.Location = new Point(20, 50);
                webHdr.Size = new Size(380, 18);
                dlg.Controls.Add(webHdr);

                RoundedCardPanel webCard = new RoundedCardPanel();
                webCard.Location = new Point(20, 72);
                webCard.Size = new Size(380, 82);
                dlg.Controls.Add(webCard);

                HubTextBox tbPort = addField(webCard, "HTTP PORT", 14, 14, 108, _serverPort.ToString(), false);

                Label lockLbl = new Label();
                lockLbl.Text = string.IsNullOrEmpty(_selectedAdapterIp)
                    ? "ADAPTER BIND"
                    : ("LOCK TO " + _selectedAdapterIp);
                lockLbl.Font = new Font("Segoe UI", 7.5F, FontStyle.Bold);
                lockLbl.ForeColor = HubColors.TextMuted;
                lockLbl.Location = new Point(140, 14);
                lockLbl.AutoSize = true;
                webCard.Controls.Add(lockLbl);

                HubToggleSwitch lockSwitch = new HubToggleSwitch();
                lockSwitch.Text = "Selected Only";
                lockSwitch.Checked = _bindAdapterOnly;
                lockSwitch.Location = new Point(140, 36);
                lockSwitch.Size = new Size(138, 28);
                webCard.Controls.Add(lockSwitch);

                // Section 2: GRANDMA2 TELNET
                HubSectionHeader ma2Hdr = new HubSectionHeader();
                ma2Hdr.Text = "GRANDMA2 TELNET";
                ma2Hdr.Location = new Point(20, 168);
                ma2Hdr.Size = new Size(380, 18);
                dlg.Controls.Add(ma2Hdr);

                RoundedCardPanel ma2Card = new RoundedCardPanel();
                ma2Card.Location = new Point(20, 190);
                ma2Card.Size = new Size(380, 144);
                dlg.Controls.Add(ma2Card);

                HubTextBox tbMa2Host = addField(ma2Card, "HOST / IP", 14, 14, 240, _ma2Host, false);
                HubTextBox tbMa2Port = addField(ma2Card, "PORT", 266, 14, 100, _ma2Port.ToString(), false);
                HubTextBox tbMa2User = addField(ma2Card, "USERNAME", 14, 78, 170, _ma2User, false);
                HubTextBox tbMa2Pass = addField(ma2Card, "PASSWORD", 196, 78, 170, _ma2Pass, true);

                Label errLbl = new Label();
                errLbl.Text = "Saved to %LocalAppData%\\VirtualGrandMA2\\config.json";
                errLbl.Font = new Font("Segoe UI", 7.5F, FontStyle.Regular);
                errLbl.ForeColor = HubColors.TextDim;
                errLbl.Location = new Point(20, 344);
                errLbl.Size = new Size(380, 18);
                errLbl.AutoEllipsis = true;
                dlg.Controls.Add(errLbl);

                HubButton btnCheckUpd = new HubButton();
                btnCheckUpd.Text = _availableUpdate != null ? ("Update " + _availableUpdate.VersionText) : "Check Updates";
                btnCheckUpd.ButtonStyle = _availableUpdate != null ? HubButtonStyle.PrimaryYellow : HubButtonStyle.GhostOutline;
                btnCheckUpd.Location = new Point(20, 368);
                btnCheckUpd.Size = new Size(124, 32);
                btnCheckUpd.Click += delegate
                {
                    if (_availableUpdate != null)
                    {
                        ShowUpdateDialog(_availableUpdate);
                        return;
                    }
                    btnCheckUpd.Enabled = false;
                    btnCheckUpd.Text = "Checking...";
                    errLbl.Text = "Checking GitHub Releases...";
                    errLbl.ForeColor = HubColors.TextMuted;
                    CheckForUpdatesAsync(true, delegate(UpdateInfo info, string err)
                    {
                        SafeInvoke(delegate
                        {
                            if (dlg.IsDisposed) return;
                            btnCheckUpd.Enabled = true;
                            if (info != null)
                            {
                                btnCheckUpd.Text = "Update " + info.VersionText;
                                btnCheckUpd.ButtonStyle = HubButtonStyle.PrimaryYellow;
                                errLbl.Text = "Update available: " + info.VersionText;
                                errLbl.ForeColor = HubColors.AccentSoftText;
                                ShowUpdateDialog(info);
                            }
                            else if (!string.IsNullOrEmpty(err))
                            {
                                btnCheckUpd.Text = "Check Updates";
                                errLbl.Text = err;
                                errLbl.ForeColor = HubColors.Warning;
                            }
                            else
                            {
                                btnCheckUpd.Text = "Check Updates";
                                errLbl.Text = "You're up to date (" + _appVersion + ").";
                                errLbl.ForeColor = HubColors.Success;
                            }
                        });
                    });
                };
                dlg.Controls.Add(btnCheckUpd);

                HubButton btnCancel = new HubButton();
                btnCancel.Text = "Cancel";
                btnCancel.ButtonStyle = HubButtonStyle.GhostOutline;
                btnCancel.Location = new Point(182, 368);
                btnCancel.Size = new Size(92, 32);
                btnCancel.Click += delegate { dlg.Close(); };
                dlg.Controls.Add(btnCancel);

                HubButton btnSave = new HubButton();
                btnSave.Text = "Save & Restart";
                btnSave.ButtonStyle = HubButtonStyle.PrimaryYellow;
                btnSave.Location = new Point(282, 368);
                btnSave.Size = new Size(118, 32);
                btnSave.Click += delegate
                {
                    int newPort;
                    int newMa2Port;
                    string newHost = tbMa2Host.Text.Trim();
                    string newUser = tbMa2User.Text.Trim();
                    if (!int.TryParse(tbPort.Text.Trim(), out newPort) || newPort < 1 || newPort > 65535)
                    {
                        errLbl.Text = "Web Server Port must be between 1 and 65535.";
                        errLbl.ForeColor = HubColors.Danger;
                        return;
                    }
                    if (!int.TryParse(tbMa2Port.Text.Trim(), out newMa2Port) || newMa2Port < 1 || newMa2Port > 65535)
                    {
                        errLbl.Text = "grandMA2 Telnet Port must be between 1 and 65535.";
                        errLbl.ForeColor = HubColors.Danger;
                        return;
                    }
                    if (string.IsNullOrEmpty(newHost)) newHost = "127.0.0.1";
                    if (string.IsNullOrEmpty(newUser)) newUser = "administrator";

                    _serverPort = newPort;
                    _ma2Host = newHost;
                    _ma2Port = newMa2Port;
                    _ma2User = newUser;
                    _ma2Pass = tbMa2Pass.Text;
                    _bindAdapterOnly = lockSwitch.Checked;
                    if (_bindAdapterOnly && string.IsNullOrEmpty(_selectedAdapterIp))
                    {
                        List<AdapterOption> adapters = GetActiveIpv4Adapters();
                        if (adapters.Count > 0) _selectedAdapterIp = adapters[0].Ip;
                    }
                    SaveConfig();
                    RefreshPrimaryUrl();
                    UpdateServerDetailText();
                    AppendLog(string.Format("[CONFIG] Saved: port={0}, MA2={1}:{2}, bindOnly={3}", _serverPort, _ma2Host, _ma2Port, _bindAdapterOnly));
                    dlg.Close();
                    RestartServer();
                };
                dlg.Controls.Add(btnSave);
                dlg.KeyPreview = true;
                dlg.KeyDown += delegate(object s, KeyEventArgs e)
                {
                    if (e.KeyCode == Keys.Escape) dlg.Close();
                };
                dlg.ShowDialog(this);
            }
        }

        private void ShowQrDialog()
        {
            RefreshPrimaryUrl();
            Bitmap qrBmp = null;
            try
            {
                qrBmp = QrEncoder.RenderBitmap(_primaryLanUrl, 7, 4);
            }
            catch (Exception ex)
            {
                AppendLog("[ERROR] QR generation failed: " + ex.Message);
                return;
            }

            using (qrBmp)
            using (Form dlg = new Form())
            {
                int boxSize = Math.Max(220, Math.Min(280, qrBmp.Width));
                int w = boxSize + 56;
                int h = 34 + boxSize + 106;
                ApplyHubDialogChrome(dlg, "Scan to Connect", w, h);

                RoundedCardPanel qrCard = new RoundedCardPanel();
                qrCard.CornerRadius = 10;
                qrCard.FillColor = Color.White;
                qrCard.BorderColor = HubColors.Border;
                qrCard.Location = new Point(28, 52);
                qrCard.Size = new Size(boxSize, boxSize);
                dlg.Controls.Add(qrCard);

                PictureBox pb = new PictureBox();
                pb.Image = qrBmp;
                pb.SizeMode = PictureBoxSizeMode.Zoom;
                pb.BackColor = Color.White;
                pb.Location = new Point(6, 6);
                pb.Size = new Size(boxSize - 12, boxSize - 12);
                pb.Cursor = Cursors.Hand;
                pb.Click += delegate { dlg.Close(); };
                qrCard.Controls.Add(pb);

                Label urlLbl = new Label();
                urlLbl.Text = _primaryLanUrl;
                urlLbl.Font = new Font("Consolas", 10.5F, FontStyle.Bold);
                urlLbl.ForeColor = HubColors.AccentSoftText;
                urlLbl.TextAlign = ContentAlignment.MiddleCenter;
                urlLbl.Location = new Point(12, 52 + boxSize + 14);
                urlLbl.Size = new Size(w - 24, 22);
                urlLbl.Cursor = Cursors.Hand;
                urlLbl.Click += delegate { CopyPrimaryUrl(); };
                dlg.Controls.Add(urlLbl);

                Label hintLbl = new Label();
                hintLbl.Text = "Scan with phone / iPad camera on the same Wi-Fi";
                hintLbl.Font = new Font("Segoe UI", 8F, FontStyle.Regular);
                hintLbl.ForeColor = HubColors.TextMuted;
                hintLbl.TextAlign = ContentAlignment.MiddleCenter;
                hintLbl.Location = new Point(12, 52 + boxSize + 38);
                hintLbl.Size = new Size(w - 24, 20);
                dlg.Controls.Add(hintLbl);

                dlg.KeyPreview = true;
                dlg.KeyDown += delegate(object s, KeyEventArgs e)
                {
                    if (e.KeyCode == Keys.Escape || e.KeyCode == Keys.Enter) dlg.Close();
                };
                dlg.ShowDialog(this);
            }
        }

        private void CopyPrimaryUrl()
        {
            try
            {
                RefreshPrimaryUrl();
                Clipboard.SetText(_primaryLanUrl);
                AppendLog("[INFO] URL copied: " + _primaryLanUrl);
            }
            catch (Exception ex)
            {
                AppendLog("[ERROR] Failed to copy URL: " + ex.Message);
            }
        }

        private void HideToTray()
        {
            Hide();
            if (!_shownTrayBalloon && _trayIcon != null)
            {
                _shownTrayBalloon = true;
                _trayIcon.ShowBalloonTip(
                    2200,
                    "MA2 Focus Server",
                    "Server is still running in the System Tray. Double-click the icon to open.",
                    ToolTipIcon.Info
                );
            }
        }

        private void ShowFromTray()
        {
            _allowInitialShow = true;
            _lastShownUtc = DateTime.UtcNow;
            Show();
            if (WindowState == FormWindowState.Minimized)
            {
                WindowState = FormWindowState.Normal;
            }
            // Brief TopMost nudge + SetForegroundWindow ensures the control window
            // reliably rises above grandMA2 onPC or other active desktop windows.
            TopMost = true;
            TopMost = false;
            BringToFront();
            Activate();
            if (IsHandleCreated) NativeMessages.SetForegroundWindow(Handle);
        }

        private void OnFormClosing(object sender, FormClosingEventArgs e)
        {
            if (!_isExiting && e.CloseReason == CloseReason.UserClosing)
            {
                e.Cancel = true;
                HideToTray();
                return;
            }
            CleanupAndShutdown();
        }

        private void ExitApp()
        {
            _isExiting = true;
            CleanupAndShutdown();
            Application.Exit();
        }

        private void CleanupAndShutdown()
        {
            if (_pollTimer != null)
            {
                _pollTimer.Stop();
            }
            StopServer();
            if (_trayIcon != null)
            {
                _trayIcon.Visible = false;
                _trayIcon.Dispose();
                _trayIcon = null;
            }
            if (_trayMenu != null)
            {
                _trayMenu.Dispose();
                _trayMenu = null;
            }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                if (_pollTimer != null) _pollTimer.Dispose();
                if (_iconGreen != null) _iconGreen.Dispose();
                if (_iconAmber != null) _iconAmber.Dispose();
                if (_iconRed != null) _iconRed.Dispose();
                if (_baseIcon != null) _baseIcon.Dispose();
                if (_brandBitmap != null) _brandBitmap.Dispose();
                if (_inlineQrBitmap != null) _inlineQrBitmap.Dispose();
            }
            base.Dispose(disposing);
        }

        private void SafeInvoke(MethodInvoker action)
        {
            if (IsDisposed || !IsHandleCreated) return;
            try
            {
                if (InvokeRequired) BeginInvoke(action);
                else action();
            }
            catch
            {
                // ignore form disposed during shutdown
            }
        }
    }

    // Minimal self-contained ISO/IEC 18004 QR Code encoder (Byte mode, EC Level L, Versions 1-4).
    // Supports URLs up to 78 UTF-8 bytes with zero external dependencies.
    internal static class QrEncoder
    {
        private static readonly int[] DataCap = { 0, 17, 32, 53, 78 };
        private static readonly int[] DataCw = { 0, 19, 34, 55, 80 };
        private static readonly int[] EcCw = { 0, 7, 10, 15, 20 };
        private static readonly int[] AlignPos = { 0, 0, 18, 22, 26 };
        // ISO/IEC 18004 Table C.1 format info bits for EC Level L (01) and masks 0..7
        private static readonly int[] FormatL = { 0x77C4, 0x72F3, 0x7DAA, 0x789D, 0x662F, 0x6318, 0x6C41, 0x6976 };

        public static Bitmap RenderBitmap(string text, int scale, int quietZone)
        {
            bool[,] modules = Encode(text);
            int n = modules.GetLength(0);
            int imgSize = (n + quietZone * 2) * scale;
            Bitmap bmp = new Bitmap(imgSize, imgSize, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
            using (Graphics g = Graphics.FromImage(bmp))
            {
                g.Clear(Color.White);
                using (SolidBrush dark = new SolidBrush(Color.FromArgb(14, 14, 16)))
                {
                    for (int r = 0; r < n; r++)
                    {
                        for (int c = 0; c < n; c++)
                        {
                            if (modules[r, c])
                            {
                                g.FillRectangle(dark, (c + quietZone) * scale, (r + quietZone) * scale, scale, scale);
                            }
                        }
                    }
                }
            }
            return bmp;
        }

        private static bool[,] Encode(string text)
        {
            byte[] data = Encoding.UTF8.GetBytes(text ?? "");
            int version = 0;
            for (int v = 1; v <= 4; v++)
            {
                if (data.Length <= DataCap[v]) { version = v; break; }
            }
            if (version == 0) throw new InvalidOperationException("URL too long for compact QR encoder.");

            int dataLen = DataCw[version];
            int ecLen = EcCw[version];
            byte[] cw = BuildCodewords(data, dataLen, ecLen);
            int size = 17 + version * 4;

            bool[,] isFunc = new bool[size, size];
            bool[,] baseMod = new bool[size, size];
            DrawFunctionPatterns(baseMod, isFunc, version, size);
            PlaceDataBits(baseMod, isFunc, cw, size);

            int bestScore = int.MaxValue;
            bool[,] bestMat = null;
            for (int mask = 0; mask < 8; mask++)
            {
                bool[,] m = (bool[,])baseMod.Clone();
                ApplyMask(m, isFunc, mask, size);
                DrawFormatInfo(m, FormatL[mask], size);
                int score = ComputePenalty(m, size);
                if (score < bestScore)
                {
                    bestScore = score;
                    bestMat = m;
                }
            }
            return bestMat ?? baseMod;
        }

        private static byte[] BuildCodewords(byte[] input, int dataCw, int ecCw)
        {
            List<int> bits = new List<int>(dataCw * 8);
            AppendBits(bits, 0x4, 4); // Byte mode
            AppendBits(bits, input.Length, 8);
            for (int i = 0; i < input.Length; i++) AppendBits(bits, input[i], 8);
            int term = Math.Min(4, dataCw * 8 - bits.Count);
            AppendBits(bits, 0, term);
            while (bits.Count % 8 != 0) bits.Add(0);

            byte[] data = new byte[dataCw];
            for (int i = 0; i < bits.Count / 8; i++)
            {
                int b = 0;
                for (int j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
                data[i] = (byte)b;
            }
            int idx = bits.Count / 8;
            bool alt = false;
            while (idx < dataCw)
            {
                data[idx++] = (byte)(alt ? 0x11 : 0xEC);
                alt = !alt;
            }

            byte[] ec = ComputeReedSolomon(data, ecCw);
            byte[] all = new byte[dataCw + ecCw];
            Buffer.BlockCopy(data, 0, all, 0, dataCw);
            Buffer.BlockCopy(ec, 0, all, dataCw, ecCw);
            return all;
        }

        private static void AppendBits(List<int> bits, int val, int count)
        {
            for (int i = count - 1; i >= 0; i--) bits.Add((val >> i) & 1);
        }

        private static byte[] ComputeReedSolomon(byte[] data, int ecLen)
        {
            byte[] gen = new byte[ecLen];
            gen[ecLen - 1] = 1;
            int root = 1;
            for (int i = 0; i < ecLen; i++)
            {
                for (int j = 0; j < ecLen; j++)
                {
                    gen[j] = GfMul(gen[j], root);
                    if (j + 1 < ecLen) gen[j] ^= gen[j + 1];
                }
                root = GfMul(root, 0x02);
            }
            byte[] rem = new byte[ecLen];
            for (int i = 0; i < data.Length; i++)
            {
                int factor = data[i] ^ rem[0];
                Array.Copy(rem, 1, rem, 0, ecLen - 1);
                rem[ecLen - 1] = 0;
                for (int j = 0; j < ecLen; j++) rem[j] ^= GfMul(gen[j], factor);
            }
            return rem;
        }

        private static byte GfMul(int x, int y)
        {
            int z = 0;
            for (int i = 7; i >= 0; i--)
            {
                z = (z << 1) ^ ((z >> 7) * 0x11D);
                z ^= ((y >> i) & 1) * x;
            }
            return (byte)z;
        }

        private static void SetFunc(bool[,] m, bool[,] isFunc, int r, int c, bool dark)
        {
            if (r < 0 || c < 0 || r >= m.GetLength(0) || c >= m.GetLength(1)) return;
            m[r, c] = dark;
            isFunc[r, c] = true;
        }

        private static void DrawFinder(bool[,] m, bool[,] isFunc, int topR, int leftC)
        {
            for (int dr = -1; dr <= 7; dr++)
            {
                for (int dc = -1; dc <= 7; dc++)
                {
                    bool inside = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
                    bool dark = inside && (dr == 0 || dr == 6 || dc == 0 || dc == 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
                    SetFunc(m, isFunc, topR + dr, leftC + dc, dark);
                }
            }
        }

        private static void DrawFunctionPatterns(bool[,] m, bool[,] isFunc, int version, int size)
        {
            DrawFinder(m, isFunc, 0, 0);
            DrawFinder(m, isFunc, 0, size - 7);
            DrawFinder(m, isFunc, size - 7, 0);

            for (int i = 8; i < size - 8; i++)
            {
                SetFunc(m, isFunc, 6, i, i % 2 == 0);
                SetFunc(m, isFunc, i, 6, i % 2 == 0);
            }

            int ap = AlignPos[version];
            if (ap > 0)
            {
                for (int dr = -2; dr <= 2; dr++)
                {
                    for (int dc = -2; dc <= 2; dc++)
                    {
                        bool dark = Math.Max(Math.Abs(dr), Math.Abs(dc)) != 1;
                        SetFunc(m, isFunc, ap + dr, ap + dc, dark);
                    }
                }
            }

            // Reserve format info strips + mandatory dark module
            for (int i = 0; i <= 8; i++)
            {
                if (!isFunc[8, i]) SetFunc(m, isFunc, 8, i, false);
                if (!isFunc[i, 8]) SetFunc(m, isFunc, i, 8, false);
            }
            for (int i = 0; i < 8; i++)
            {
                SetFunc(m, isFunc, 8, size - 1 - i, false);
            }
            for (int i = 0; i < 7; i++)
            {
                SetFunc(m, isFunc, size - 1 - i, 8, false);
            }
            SetFunc(m, isFunc, size - 8, 8, true);
        }

        private static void PlaceDataBits(bool[,] m, bool[,] isFunc, byte[] cw, int size)
        {
            int bitIdx = 0;
            int totalBits = cw.Length * 8;
            bool upward = true;
            for (int right = size - 1; right >= 1; right -= 2)
            {
                if (right == 6) right = 5;
                for (int step = 0; step < size; step++)
                {
                    int r = upward ? (size - 1 - step) : step;
                    for (int j = 0; j < 2; j++)
                    {
                        int c = right - j;
                        if (!isFunc[r, c] && bitIdx < totalBits)
                        {
                            m[r, c] = ((cw[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1) == 1;
                            bitIdx++;
                        }
                    }
                }
                upward = !upward;
            }
        }

        private static void ApplyMask(bool[,] m, bool[,] isFunc, int mask, int size)
        {
            for (int r = 0; r < size; r++)
            {
                for (int c = 0; c < size; c++)
                {
                    if (isFunc[r, c]) continue;
                    bool inv;
                    switch (mask)
                    {
                        case 0: inv = (r + c) % 2 == 0; break;
                        case 1: inv = r % 2 == 0; break;
                        case 2: inv = c % 3 == 0; break;
                        case 3: inv = (r + c) % 3 == 0; break;
                        case 4: inv = (r / 2 + c / 3) % 2 == 0; break;
                        case 5: inv = ((r * c) % 2) + ((r * c) % 3) == 0; break;
                        case 6: inv = (((r * c) % 2) + ((r * c) % 3)) % 2 == 0; break;
                        default: inv = (((r + c) % 2) + ((r * c) % 3)) % 2 == 0; break;
                    }
                    if (inv) m[r, c] = !m[r, c];
                }
            }
        }

        private static void DrawFormatInfo(bool[,] m, int bits, int size)
        {
            // ISO/IEC 18004 Fig 25: MSB (bit 14) starts at (8,0) & (size-1,8), LSB (bit 0) ends at (0,8) & (8,size-1)
            for (int i = 0; i <= 5; i++) m[8, i] = ((bits >> (14 - i)) & 1) == 1;
            m[8, 7] = ((bits >> 8) & 1) == 1;
            m[8, 8] = ((bits >> 7) & 1) == 1;
            m[7, 8] = ((bits >> 6) & 1) == 1;
            for (int i = 9; i < 15; i++) m[14 - i, 8] = ((bits >> (14 - i)) & 1) == 1;

            for (int i = 0; i < 7; i++) m[size - 1 - i, 8] = ((bits >> (14 - i)) & 1) == 1;
            for (int i = 7; i < 15; i++) m[8, size - 15 + i] = ((bits >> (14 - i)) & 1) == 1;
        }

        private static int ComputePenalty(bool[,] m, int size)
        {
            int pen = 0;
            for (int r = 0; r < size; r++)
            {
                int run = 1;
                for (int c = 1; c < size; c++)
                {
                    if (m[r, c] == m[r, c - 1]) run++;
                    else { if (run >= 5) pen += run - 2; run = 1; }
                }
                if (run >= 5) pen += run - 2;
            }
            for (int c = 0; c < size; c++)
            {
                int run = 1;
                for (int r = 1; r < size; r++)
                {
                    if (m[r, c] == m[r - 1, c]) run++;
                    else { if (run >= 5) pen += run - 2; run = 1; }
                }
                if (run >= 5) pen += run - 2;
            }
            for (int r = 0; r < size - 1; r++)
            {
                for (int c = 0; c < size - 1; c++)
                {
                    bool v = m[r, c];
                    if (m[r, c + 1] == v && m[r + 1, c] == v && m[r + 1, c + 1] == v) pen += 3;
                }
            }
            return pen;
        }
    }
}
